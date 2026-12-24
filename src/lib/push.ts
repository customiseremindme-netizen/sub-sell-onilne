import { createCipheriv, createECDH, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign, type JsonWebKey } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, settings, users } from "@/db";
import { forgetSecret, ownSecret, readSecret, writeSecret } from "./connect";
import { decrypt, encrypt, sha256 } from "./crypto";
import { APP_URL, IS_HTTPS } from "./env";

/*
 * Alerts on staff phones and computers (Web Push). Each message is encrypted for one device (RFC 8291) and signed
 * by this shop (RFC 8292), so the push service of Google, Apple, Mozilla or Microsoft carries it without reading it.
 */

export type Device = { id: string; userId: number; endpoint: string; p256dh: string; auth: string; name: string; at: string };
export type Alert = { title: string; body: string; url: string };

/** Browsers choose the address we send to, so only the real push services are accepted. */
const SERVICES = ["googleapis.com", "google.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];
export function pushService(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return endpoint.length <= 1000 && u.protocol === "https:" && !u.port && !u.username && SERVICES.some((s) => u.hostname.endsWith("." + s));
  } catch { return false; }
}
export const deviceId = (endpoint: string) => sha256(endpoint).slice(0, 24);

const b64 = (s: string) => Buffer.from(s, "base64url");

/** Encrypts a message for one device. `own` exists so that a test can repeat the example in the standard. */
export function seal(text: string, p256dh: string, auth: string, own?: { key: string; salt: string }) {
  const mine = createECDH("prime256v1");
  if (own) mine.setPrivateKey(b64(own.key)); else mine.generateKeys();
  const theirs = b64(p256dh), pub = mine.getPublicKey(), salt = own ? b64(own.salt) : randomBytes(16);
  const hkdf = (secret: Uint8Array, s: Uint8Array, info: Buffer, n: number) => new Uint8Array(hkdfSync("sha256", secret, s, info, n));
  const ikm = hkdf(mine.computeSecret(theirs), b64(auth), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, pub]), 32);
  const c = createCipheriv("aes-128-gcm", hkdf(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hkdf(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const size = Buffer.alloc(5);
  size.writeUInt32BE(4096);
  size[4] = pub.length;
  return Buffer.concat([salt, size, pub, c.update(text, "utf8"), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}

/** This shop's own signing keys. The public half goes to each browser when it subscribes. */
export const pushKeys = () => ownSecret<{ pub: string; jwk: JsonWebKey }>("push", () => {
  const jwk = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  return { jwk, pub: Buffer.concat([Buffer.from([4]), b64(jwk.x!), b64(jwk.y!)]).toString("base64url") };
});

export async function sendTo(d: Device, a: Alert) {
  const k = await pushKeys(), part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const claim = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(d.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: IS_HTTPS ? APP_URL : "https://example.com" })}`;
  const signature = sign("sha256", Buffer.from(claim), { key: createPrivateKey({ key: k.jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }).toString("base64url");
  const res = await fetch(d.endpoint, {
    method: "POST", redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { authorization: `vapid t=${claim}.${signature}, k=${k.pub}`, "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "high" },
    body: new Uint8Array(seal(JSON.stringify({ ...a, title: a.title.slice(0, 120), body: a.body.slice(0, 400) }), d.p256dh, d.auth)),
  });
  return res.status;
}

export const devices = async () => (await readSecret<Device[]>("devices")) ?? [];

/** Changes the list under a lock, so two phones added at the same moment are both kept. */
export async function changeDevices(fn: (list: Device[]) => Device[]) {
  // Only a row that exists can be locked properly. Without it, two first phones would block each other.
  await db.insert(settings).ignore().values({ key: "secret:devices", value: encrypt("[]") });
  await db.transaction(async (tx) => {
    const [rows] = (await tx.execute(sql`SELECT value FROM settings WHERE \`key\` = 'secret:devices' FOR UPDATE`)) as unknown as [{ value: string }[]];
    let list: Device[] = [];
    if (rows[0]) try { list = JSON.parse(decrypt(rows[0].value)) as Device[]; } catch { /* saved with another key: start again */ }
    await writeSecret("devices", fn(list).slice(-40), tx);
  });
  forgetSecret("devices"); // another request may have read the old list before this was saved
}

/** Sends to everyone who may see it. Throws when nobody got it and trying again could help. */
export async function pushStaff(a: Alert, adminOnly = false) {
  const all = await devices();
  if (!all.length) return 0;
  const staff = new Set((await db.select({ id: users.id }).from(users).where(and(eq(users.status, "active"), inArray(users.role, adminOnly ? ["admin"] : ["admin", "staff"])))).map((u) => u.id));
  const to = all.filter((d) => staff.has(d.userId)), gone: string[] = [];
  let sent = 0, problem = "";
  await Promise.all(to.map(async (d) => {
    try {
      const s = await sendTo(d, a);
      if (s === 404 || s === 410) gone.push(d.id); // the browser unsubscribed or the app was removed
      else if (s >= 200 && s < 300) sent++;
      else problem = `The push service answered ${s}.`;
    } catch (e) { problem = (e as Error).message; }
  }));
  if (gone.length) await changeDevices((list) => list.filter((d) => !gone.includes(d.id)));
  if (!sent && problem) throw new Error(problem);
  return sent;
}
