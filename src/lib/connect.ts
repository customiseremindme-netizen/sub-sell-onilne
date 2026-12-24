import { eq } from "drizzle-orm";
import { db, settings, type DB, type Role } from "@/db";
import { decrypt, encrypt } from "./crypto";
import { RAZORPAY, SMTP } from "./env";

/*
 * What the owner connects from the admin area: payment keys and the email account. Kept encrypted beside the
 * settings and never sent to a browser. Values set on the server are used when nothing is saved here.
 */

const TTL = 15_000;
const mem = ((globalThis as unknown as { secretCache?: Map<string, { at: number; value: unknown }> }).secretCache ??= new Map());

export const forgetSecret = (name: string) => void mem.delete(name);

export async function readSecret<T>(name: string): Promise<T | null> {
  const hit = mem.get(name);
  if (hit && Date.now() - hit.at < TTL) return hit.value as T | null;
  const [r] = await db.select({ v: settings.value }).from(settings).where(eq(settings.key, `secret:${name}`)).limit(1);
  let value: T | null = null;
  // With a different ENCRYPTION_KEY the owner has to connect again, but the shop must stay open.
  if (r) try { value = JSON.parse(decrypt(r.v)) as T; } catch (e) { console.error(`The saved "${name}" connection cannot be read.`, e); }
  mem.set(name, { at: Date.now(), value });
  return value;
}

export async function writeSecret(name: string, value: object | null, tx: DB = db) {
  const key = `secret:${name}`;
  if (value) {
    const sealed = encrypt(JSON.stringify(value));
    await tx.insert(settings).values({ key, value: sealed }).onDuplicateKeyUpdate({ set: { value: sealed } });
  } else await tx.delete(settings).where(eq(settings.key, key));
  mem.delete(name);
}

/** Reads a value this shop makes for itself, making it the first time. If two processes do so together, the first one saved wins. */
export async function ownSecret<T extends object>(name: string, make: () => T): Promise<T> {
  const have = await readSecret<T>(name);
  if (have) return have;
  await db.insert(settings).ignore().values({ key: `secret:${name}`, value: encrypt(JSON.stringify(make())) });
  mem.delete(name);
  const now = await readSecret<T>(name);
  if (now) return now;
  const fresh = make();
  await writeSecret(name, fresh);
  return fresh;
}

export type RazorpayKeys = { keyId: string; keySecret: string; webhookSecret: string; at?: string };
export async function razorpay() {
  const saved = await readSecret<RazorpayKeys>("razorpay"), k: RazorpayKeys = saved ?? RAZORPAY;
  return { ...k, saved: Boolean(saved), ready: Boolean(k.keyId && k.keySecret), test: k.keyId.startsWith("rzp_test_") };
}

/** Razorpay's test cards are public, so with test keys anyone could order for free. Only staff may pay with them. */
export async function razorpayOpenTo(role: Role = "customer") {
  const r = await razorpay();
  return r.ready && (!r.test || role !== "customer");
}

export type Smtp = { host: string; port: number; user: string; pass: string; from: string };
export async function smtp() {
  const saved = await readSecret<Smtp>("smtp"), m: Smtp = saved ?? SMTP;
  return { ...m, saved: Boolean(saved), ready: Boolean(m.host) };
}
/** False until a mailbox is connected. Until then no page may promise an email. */
export const emailWorks = async () => (await smtp()).ready;
