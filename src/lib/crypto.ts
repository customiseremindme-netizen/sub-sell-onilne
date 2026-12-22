import {
  createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual,
} from "node:crypto";

function encryptionKey() {
  const key = Buffer.from(process.env.ENCRYPTION_KEY || "", "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 random bytes in base64. See .env.example.");
  return key;
}

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext>, base64url. */
export function encrypt(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function decrypt(sealed: string) {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || body === undefined) throw new Error("Unrecognised ciphertext");
  const d = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"), { authTagLength: 16 });
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Keyed hash, so a leaked table cannot be used to test guesses at licence keys. */
export const blindIndex = (s: string) => createHmac("sha256", encryptionKey()).update("idx:" + s).digest("hex");

export const newToken = () => randomBytes(32).toString("base64url");

export function safeEqual(a: string, b: string) {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L
export const randomCode = (len: number) => Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

// ---- Passwords: scrypt, N=2^15, r=8, p=3 (OWASP-recommended parameters) ------------------------
const S = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 32, S, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await derive(pw, salt)).toString("base64url")}`;
}

const DUMMY = `scrypt$${randomBytes(16).toString("base64url")}$${randomBytes(32).toString("base64url")}`;

/** Pass null when the account does not exist: it takes the same time and returns false. */
export async function verifyPassword(pw: string, stored: string | null) {
  const [, salt, hash] = (stored || DUMMY).split("$");
  if (!salt || !hash) return false;
  const got = await derive(pw, Buffer.from(salt, "base64url"));
  const want = Buffer.from(hash, "base64url");
  return got.length === want.length && timingSafeEqual(got, want) && stored !== null;
}

// ---- TOTP (RFC 6238, SHA-1, 6 digits, 30 s): works with Google Authenticator, Authy, 1Password --
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  let bits = "";
  for (const b of randomBytes(20)) bits += b.toString(2).padStart(8, "0");
  return bits.match(/.{5}/g)!.map((x) => B32[parseInt(x, 2)]).join("");
}
function b32decode(s: string) {
  let bits = "";
  for (const ch of s) bits += B32.indexOf(ch).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) || []).map((x) => parseInt(x, 2)));
}
export function totpAt(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[19]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Returns the matched time step (store it: a step may be used once only), or null. */
export function checkTotp(secret: string, code: string, lastStep: number | null, now = Date.now()) {
  const step = Math.floor(now / 30000);
  for (const s of [step, step - 1, step + 1]) {
    if ((lastStep === null || s > lastStep) && safeEqual(totpAt(secret, s), code)) return s;
  }
  return null;
}
