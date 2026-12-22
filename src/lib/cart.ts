import "server-only";
import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, users } from "@/db";
import { IS_HTTPS } from "./env";
import type { CartLine } from "./orders";

const NAME = "cart";
export async function readCart(): Promise<CartLine[]> {
  try {
    const v: unknown = JSON.parse((await cookies()).get(NAME)?.value || "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is CartLine => Array.isArray(x) && x.length === 2 && x.every((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31)).slice(0, 20).map(([a, b]) => [a, Math.min(b, 50)]);
  } catch { return []; }
}
export async function writeCart(lines: CartLine[]) {
  const jar = await cookies();
  if (!lines.length) { jar.delete(NAME); jar.delete("coupon"); return; }
  jar.set(NAME, JSON.stringify(lines.slice(0, 20)), { httpOnly: true, sameSite: "lax", secure: IS_HTTPS, path: "/", maxAge: 30 * 86400 });
}
export const readCoupon = async () => (await cookies()).get("coupon")?.value.slice(0, 32) || undefined;
export async function writeCoupon(code: string | null) {
  const jar = await cookies();
  if (code) jar.set("coupon", code, { httpOnly: true, sameSite: "lax", secure: IS_HTTPS, path: "/", maxAge: 86400 });
  else jar.delete("coupon");
}
/** The friend whose invite link a visitor arrived with, if any. */
export async function guestReferrer() {
  const code = (await cookies()).get("ref")?.value.toUpperCase().slice(0, 16);
  if (!code) return null;
  const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.referralCode, code), eq(users.status, "active"))).limit(1);
  return u?.id ?? null;
}
