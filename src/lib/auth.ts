import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt, ne } from "drizzle-orm";
import { auditLogs, db, sessions, tokens, users, type Role } from "@/db";
import { newToken, sha256 } from "./crypto";
import { APP_URL, IS_HTTPS } from "./env";
import { getSettings } from "./settings";

const COOKIE = IS_HTTPS ? "__Host-sid" : "sid";
const LIFETIME_DAYS: Record<Role, number> = { customer: 30, staff: 1, admin: 1 };

export async function clientIp() {
  const h = await headers();
  const hops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
  const chain = (h.get("x-forwarded-for") || "").split(",").map((s) => s.trim()).filter(Boolean);
  // Only the last `hops` entries were written by our own proxies; anything earlier can be forged.
  return (chain[chain.length - Math.max(1, hops)] || h.get("x-real-ip") || "unknown").slice(0, 45);
}

export async function startSession(user: { id: number; role: Role }, mfaPending = false) {
  const token = newToken();
  const h = await headers();
  const ms = mfaPending ? 10 * 60_000 : LIFETIME_DAYS[user.role] * 86_400_000;
  await endSession(); // never carry an old session id across a login
  await db.insert(sessions).values({
    tokenHash: sha256(token), userId: user.id, mfaPending, ip: await clientIp(),
    userAgent: (h.get("user-agent") || "").slice(0, 255), expiresAt: new Date(Date.now() + ms),
  });
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: IS_HTTPS, sameSite: "lax", path: "/", maxAge: Math.floor(ms / 1000) });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
  jar.delete({ name: COOKIE, path: "/", secure: IS_HTTPS });
}

const loadSession = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await db.select({ session: sessions, user: users }).from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, new Date()), eq(users.status, "active")))
    .limit(1);
  if (!row) return null;
  if (Date.now() - row.session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, row.session.id));
  }
  return row;
});

/** The signed-in user, or null. A login still waiting for its 2FA code counts as not signed in. */
export async function getUser() {
  const s = await loadSession();
  return s && !s.session.mfaPending ? s.user : null;
}
export async function getPendingMfa() {
  const s = await loadSession();
  return s?.session.mfaPending ? s : null;
}
export const currentSessionId = async () => (await loadSession())?.session.id ?? null;

export const safeNext = (n: unknown, fallback = "/account") =>
  typeof n === "string" && /^\/(?![/\\])[\w\-./?=&%#]*$/.test(n) ? n : fallback;

export async function requireUser(next = "/account") {
  const u = await getUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}

/** Gate for every admin page and admin action. Staff may work on orders, stock and tickets. */
export async function requireStaff(level: "staff" | "admin" = "staff") {
  const u = await requireUser("/admin");
  if (u.role === "customer") redirect("/account");
  if (level === "admin" && u.role !== "admin") redirect("/admin?denied=1");
  if (!u.totpEnabledAt && (await getSettings()).requireAdmin2fa) redirect("/account/security?setup=1");
  return u;
}

export async function signOutEverywhere(userId: number, exceptSession?: number | null) {
  await db.delete(sessions).where(exceptSession ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSession)) : eq(sessions.userId, userId));
}

export async function audit(user: { id: number; email: string } | null, action: string, detail = "") {
  let ip: string | null = null;
  try { ip = await clientIp(); } catch { /* called from a background job */ }
  await db.insert(auditLogs).values({ userId: user?.id ?? null, actor: user?.email ?? "system", action, detail: detail.slice(0, 500), ip });
}

/** CSRF guard for route handlers. Server Actions already get this check from Next.js. */
export async function sameOrigin() {
  return (await headers()).get("origin") === new URL(APP_URL).origin;
}

/** What is stored for a link. `bind` ties it to one value, such as a new email address, so neither can be swapped. */
export const linkHash = (token: string, bind = "") => sha256(bind ? `${token}|${bind}` : token);

/** One live link of each kind per person: a new one replaces the old. */
export async function issueToken(userId: number, type: "verify" | "reset" | "email", minutes: number, bind = "") {
  await db.delete(tokens).where(and(eq(tokens.userId, userId), eq(tokens.type, type)));
  const t = newToken();
  await db.insert(tokens).values({ userId, type, tokenHash: linkHash(t, bind), expiresAt: new Date(Date.now() + minutes * 60_000) });
  return t;
}
