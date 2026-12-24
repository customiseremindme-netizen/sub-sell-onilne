import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db, emails, orderItems, orders, pool, products, settings, users, variants } from "@/db";
import { noteMissing, wanted } from "@/lib/catalog";
import { forgetSecret, razorpay, razorpayOpenTo, readSecret, smtp, writeSecret } from "@/lib/connect";
import { confirmPassword, moveEmail } from "@/lib/confirm";
import { decrypt, hashPassword, randomCode } from "@/lib/crypto";
import { dialable, readyNote, UNFINISHED } from "@/lib/delivery";
import { runJobs } from "@/lib/jobs";
import { alertAdmin, flushEmails } from "@/lib/mail";
import { markPaid } from "@/lib/orders";
import { changeDevices, deviceId, devices, pushKeys, pushService, pushStaff, seal, type Device } from "@/lib/push";
import { TOO_MANY } from "@/lib/ratelimit";
import { validWebhookSignature } from "@/lib/razorpay";
import { getSettings, saveSettings } from "@/lib/settings";

let n = 0;
const person = async (x: Partial<typeof users.$inferInsert> = {}) => {
  const [{ insertId }] = await db.insert(users).values({ email: `c${++n}@example.com`, name: "Asha", passwordHash: "x", referralCode: randomCode(8), ...x });
  return (await db.select().from(users).where(eq(users.id, insertId)))[0]!;
};
/** A phone as the browser would describe it, with the private half kept so that the test can read its messages. */
const phone = (userId: number, name = "a") => {
  const e = createECDH("prime256v1"), auth = randomBytes(16), endpoint = `https://fcm.googleapis.com/fcm/send/${name}`;
  e.generateKeys();
  const d: Device = { id: deviceId(endpoint), userId, endpoint, p256dh: e.getPublicKey("base64url"), auth: auth.toString("base64url"), name, at: "" };
  const read = (body: Uint8Array) => {
    const b = Buffer.from(body), salt = b.subarray(0, 16), pub = b.subarray(21, 86), data = b.subarray(86);
    const h = (k: Uint8Array, s: Uint8Array, i: Buffer, len: number) => new Uint8Array(hkdfSync("sha256", k, s, i, len));
    const ikm = h(e.computeSecret(pub), auth, Buffer.concat([Buffer.from("WebPush: info\0"), e.getPublicKey(), pub]), 32);
    const c = createDecipheriv("aes-128-gcm", h(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16), h(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    c.setAuthTag(data.subarray(-16));
    return JSON.parse(Buffer.concat([c.update(data.subarray(0, -16)), c.final()]).toString().replace(/\u0002$/, ""));
  };
  return { d, read };
};
const answers = (fn: (url: string, init: RequestInit) => number) => vi.spyOn(globalThis, "fetch").mockImplementation(async (u, i) => new Response(null, { status: fn(String(u), i!) }));
const paidOrder = async (u: { id: number; email: string }, hoursAgo: number) => {
  const [{ insertId: productId }] = await db.insert(products).values({ slug: `m${++n}`, name: "SonyLIV", description: "", type: "manual", status: "active" });
  const [{ insertId: variantId }] = await db.insert(variants).values({ productId, name: "6 months", pricePaise: 18900 });
  const at = new Date(Date.now() - hoursAgo * 3600_000);
  const [{ insertId: id }] = await db.insert(orders).values({ number: `SS-T${++n}`, userId: u.id, email: u.email, billingName: "Asha", subtotalPaise: 18900, totalPaise: 18900, provider: "upi", termsAcceptedAt: at, createdAt: at, expiresAt: at });
  await db.insert(orderItems).values({ orderId: id, productId, variantId, productName: "SonyLIV", variantName: "6 months", type: "manual", unitPaise: 18900, qty: 1 });
  await markPaid(id, { provider: "upi", paymentId: `ref${id}`, amountPaise: 18900 });
  await db.update(orders).set({ paidAt: at }).where(eq(orders.id, id));
  return id;
};

beforeAll(() => migrate(db, { migrationsFolder: "./drizzle" }));
beforeEach(async () => {
  const [rows] = (await db.execute(sql`SHOW TABLES`)) as unknown as [Record<string, string>[]];
  for (const r of rows) { const t = Object.values(r)[0]!; if (!t.startsWith("__")) await db.execute(sql.raw(`TRUNCATE TABLE \`${t}\``)); }
  await saveSettings({});
  for (const x of ["razorpay", "smtp", "push", "devices"]) forgetSecret(x);
});
afterEach(() => { vi.restoreAllMocks(); });
afterAll(() => pool.end());

describe("connections saved by the owner", () => {
  it("keeps them encrypted, uses them before the server's own, and leaves the settings alone", async () => {
    expect(await razorpay()).toMatchObject({ saved: false, ready: false });
    await writeSecret("razorpay", { keyId: "rzp_live_abc", keySecret: "topsecret", webhookSecret: "hook" });
    const [row] = await db.select().from(settings).where(eq(settings.key, "secret:razorpay"));
    expect(row!.value).not.toContain("topsecret");
    expect(decrypt(row!.value)).toContain("topsecret");
    expect(await razorpay()).toMatchObject({ saved: true, ready: true, test: false, keySecret: "topsecret" });
    expect(JSON.stringify(await getSettings())).not.toContain("secret:");
    await writeSecret("razorpay", null);
    expect(await razorpay()).toMatchObject({ saved: false, ready: false });
    expect(await smtp()).toMatchObject({ ready: false });
  });
  it("offers test keys to staff only, because anyone can pay with Razorpay's test cards", async () => {
    await writeSecret("razorpay", { keyId: "rzp_test_abc", keySecret: "s", webhookSecret: "" });
    expect(await razorpayOpenTo()).toBe(false);
    expect(await razorpayOpenTo("customer")).toBe(false);
    expect(await razorpayOpenTo("admin")).toBe(true);
    await writeSecret("razorpay", { keyId: "rzp_live_abc", keySecret: "s", webhookSecret: "" });
    expect(await razorpayOpenTo("customer")).toBe(true);
    // With no webhook secret, no message may pass, not even one signed with an empty key.
    expect(await validWebhookSignature("{}", "")).toBe(false);
  });
  it("stays open when the saved values can no longer be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await db.insert(settings).values({ key: "secret:razorpay", value: "v1.broken.broken.broken" });
    expect(await razorpay()).toMatchObject({ saved: false, ready: false });
  });
});

describe("alerts on staff phones", () => {
  it("encrypts exactly like the example in RFC 8291", () => {
    const out = seal("When I grow up, I want to be a watermelon", "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", { key: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", salt: "DGv6ra1nlYgDCS1FRnbzlw" });
    expect(out.toString("base64url")).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });
  it("only ever sends to the real push services", () => {
    for (const x of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-pn1p.notify.windows.com/w/?token=x"]) expect(pushService(x)).toBe(true);
    for (const x of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://evil.example/fcm.googleapis.com", "https://fcm.googleapis.com.evil.example/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "nonsense"]) expect(pushService(x)).toBe(false);
  });
  it("sends a signed message that only that phone can read, and forgets phones that are gone", async () => {
    const boss = await person({ role: "admin" }), helper = await person({ role: "staff" }), left = await person();
    const a = phone(boss.id, "boss"), b = phone(helper.id, "helper"), c = phone(left.id, "left"), g = phone(boss.id, "gone");
    await Promise.all([a, b, c, g].map(async ({ d }) => changeDevices((l) => [...l, d])));
    expect(await devices()).toHaveLength(4);
    const got: [string, RequestInit][] = [];
    answers((u, i) => { got.push([u, i]); return u.endsWith("gone") ? 410 : 201; });
    expect(await pushStaff({ title: "SS-1 needs delivery", body: "SonyLIV", url: "/admin/orders/SS-1" })).toBe(2);
    expect(got.map(([u]) => u.split("/").pop()).sort()).toEqual(["boss", "gone", "helper"]); // a former member of staff gets nothing
    expect((await devices()).map((d) => d.name).sort()).toEqual(["boss", "helper", "left"]);
    const mine = got.find(([u]) => u.endsWith("boss"))![1];
    expect(a.read(mine.body as Uint8Array)).toEqual({ title: "SS-1 needs delivery", body: "SonyLIV", url: "/admin/orders/SS-1" });
    expect(() => b.read(mine.body as Uint8Array)).toThrow();
    const [, jwt, key] = /^vapid t=([^,]+), k=(.+)$/.exec((mine.headers as Record<string, string>).authorization!)!;
    const [head, claims, signature] = jwt!.split("."), raw = Buffer.from(key!, "base64url");
    const pub = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: raw.subarray(1, 33).toString("base64url"), y: raw.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(signature!, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(claims!, "base64url").toString()).aud).toBe("https://fcm.googleapis.com");
    expect((await pushKeys()).pub).toBe(key);
    got.length = 0;
    await pushStaff({ title: "Keys changed", body: "", url: "/" }, true);
    expect(got.map(([u]) => u.split("/").pop())).toEqual(["boss"]);
  });
  it("goes through the outbox, tries again after a failure, and says nothing when no phone is set up", async () => {
    await alertAdmin("Test", ["x"], "/admin");
    expect(await db.select().from(emails)).toHaveLength(0);
    const boss = await person({ role: "admin" });
    await changeDevices(() => [phone(boss.id).d]);
    await alertAdmin("SS-9 needs delivery", ["SonyLIV"], "/admin/orders/SS-9");
    let up = false;
    answers(() => (up ? 201 : 503));
    expect(await flushEmails()).toEqual({ sent: 0, failed: 1 });
    expect((await db.select().from(emails))[0]).toMatchObject({ to: "push:staff", status: "queued", attempts: 1 });
    up = true;
    await db.update(emails).set({ nextAttemptAt: new Date(Date.now() - 5000) });
    expect(await flushEmails()).toEqual({ sent: 1, failed: 0 });
    expect((await db.select().from(emails))[0]!.status).toBe("sent");
  });
  it("warns once at 20 hours and once at 44, and never about delivered orders", async () => {
    const boss = await person({ role: "admin" }), u = await person();
    await changeDevices(() => [phone(boss.id).d]);
    answers(() => 201);
    const id = await paidOrder(u, 21);
    await paidOrder(u, 2);
    await flushEmails();
    const titles = async () => (await db.select({ s: emails.subject }).from(emails).where(eq(emails.to, "push:staff"))).map((x) => x.s).filter((s) => /wait/.test(s));
    await runJobs(); await runJobs();
    expect(await titles()).toHaveLength(1);
    await db.update(orders).set({ paidAt: new Date(Date.now() - 45 * 3600_000) }).where(eq(orders.id, id));
    await runJobs(); await runJobs();
    expect(await titles()).toHaveLength(2);
  });
});

describe("closing old orders", () => {
  it("gives up on an order that Razorpay no longer knows, two days after it expired", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await writeSecret("razorpay", { keyId: "rzp_live_new", keySecret: "s", webhookSecret: "" });
    answers(() => 401);
    const u = await person(), at = (h: number) => new Date(Date.now() - h * 3600_000);
    for (const [number, h] of [["SS-NEW", 2], ["SS-OLD", 60]] as const) await db.insert(orders).values({ number, userId: u.id, email: u.email, billingName: "A", subtotalPaise: 100, totalPaise: 100, provider: "razorpay", providerOrderId: `order_${number}`, termsAcceptedAt: at(h + 1), createdAt: at(h + 1), expiresAt: at(h) });
    await runJobs();
    const s = new Map((await db.select().from(orders)).map((o) => [o.number, o.status]));
    expect(s.get("SS-NEW")).toBe("pending");
    expect(s.get("SS-OLD")).toBe("cancelled");
  });
});

describe("small helpers", () => {
  it("moves a person's orders with their new email, and never onto someone else's", async () => {
    const u = await person(), other = await person();
    await paidOrder(u, 1);
    expect(await moveEmail(u, other.email, true)).toBe(false);
    expect(await moveEmail(u, "new@example.com", true)).toBe(true);
    expect((await db.select().from(orders))[0]!.email).toBe("new@example.com");
    expect((await db.select().from(users).where(eq(users.id, u.id)))[0]).toMatchObject({ email: "new@example.com" });
  });
  it("lets the owner confirm many changes in a row, but stops someone guessing the password", async () => {
    const u = await person({ passwordHash: await hashPassword("right-password-1") }), ask = (pw: string) => { const fd = new FormData(); fd.set("current", pw); return confirmPassword(u, fd); };
    for (let i = 0; i < 12; i++) expect(await ask("right-password-1")).toBeNull();
    for (let i = 0; i < 10; i++) expect((await ask("wrong"))?.fields?.current).toBeTruthy();
    expect((await ask("right-password-1"))?.error).toBe(TOO_MANY);
  });
  it("counts searches that found nothing, without keeping personal details", async () => {
    for (const x of ["Netflix", "netflix ", "9876543210", "me@example.com"]) await noteMissing(x, "1.1.1.1");
    expect(await wanted()).toEqual([{ text: "netflix", n: 2 }]);
  });
  it("writes a delivery note that fits the plan and refuses an unfinished one", () => {
    const p = { type: "manual" as const };
    expect(readyNote({ ...p, name: "SonyLIV", access: "number" }, "9876543210")).toContain("SonyLIV is active on 9876543210");
    expect(UNFINISHED.test(readyNote({ ...p, name: "SonyLIV", access: "number" }, null))).toBe(false);
    for (const access of ["link", "code"]) expect(UNFINISHED.test(readyNote({ ...p, name: "Prime", access }, null))).toBe(true);
    expect([dialable("9876543210"), dialable("+91 98765 43210"), dialable("098765-43210"), dialable("12345"), dialable(null)]).toEqual(["919876543210", "919876543210", "919876543210", null, null]);
  });
});
