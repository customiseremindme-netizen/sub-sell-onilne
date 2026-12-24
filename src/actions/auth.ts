"use server";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, sessions, tokens, users } from "@/db";
import { audit, clientIp, currentSessionId, endSession, getPendingMfa, getUser, issueToken, linkHash, safeNext, signOutEverywhere, startSession } from "@/lib/auth";
import { moveEmail, spendCode } from "@/lib/confirm";
import { emailWorks } from "@/lib/connect";
import { hashPassword, newToken, randomCode, sha256, verifyPassword } from "@/lib/crypto";
import { fail, done, guard, parse, zEmail, zName, zPassword, zCheck, type FormState } from "@/lib/form";
import { flushEmails, queueEmail } from "@/lib/mail";
import { rateLimit, TOO_MANY } from "@/lib/ratelimit";

async function sendVerification(u: { id: number; email: string }) {
  const t = await issueToken(u.id, "verify", 24 * 60);
  await queueEmail({ to: u.email, subject: "Confirm your email address", heading: "Confirm your email address",
    lines: ["This lets us reach you about your orders and helps you recover your account. The link works for 24 hours."], cta: { label: "Confirm email", path: `/verify-email?token=${t}` } });
  after(() => flushEmails());
}

export async function register(_: FormState, fd: FormData) {
  return guard(async () => {
    if (fd.get("website")) return fail("Could not create the account."); // hidden field that only bots fill in
    const f = parse(z.object({ name: zName, email: zEmail, password: zPassword, referral: z.string().trim().max(16).optional(), terms: zCheck.refine(Boolean, "Please accept the terms to continue."), next: z.string().optional() }), fd);
    if (f.bad) return f.bad;
    // Indian mobile networks put many customers behind one address, so limits by address are loose. Limits by account stay tight.
    if (!(await rateLimit(`register:${await clientIp()}`, 40, 3600))) return fail(TOO_MANY);
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, f.data.email)).limit(1);
    if (taken) return fail("Please check the highlighted fields.", { email: "An account with this email already exists. Sign in instead." });
    const jar = await cookies();
    const code = (f.data.referral || jar.get("ref")?.value || "").toUpperCase();
    const [friend] = code ? await db.select({ id: users.id }).from(users).where(and(eq(users.referralCode, code), eq(users.status, "active"))).limit(1) : [];
    const [{ insertId }] = await db.insert(users).values({ name: f.data.name, email: f.data.email, passwordHash: await hashPassword(f.data.password), referralCode: randomCode(8), referredById: friend?.id });
    jar.delete("ref");
    await sendVerification({ id: insertId, email: f.data.email });
    await startSession({ id: insertId, role: "customer" });
    redirect(safeNext(f.data.next));
  });
}

export async function login(_: FormState, fd: FormData) {
  return guard(async () => {
    const f = parse(z.object({ email: zEmail, password: z.string().min(1, "Enter your password.").max(200), next: z.string().optional() }), fd);
    if (f.bad) return f.bad;
    const wrong = "That email and password do not match.";
    if (!(await rateLimit(`login-ip:${await clientIp()}`, 100, 900)) || !(await rateLimit(`login:${sha256(f.data.email)}`, 15, 900))) return fail(TOO_MANY);
    const [u] = await db.select().from(users).where(eq(users.email, f.data.email)).limit(1);
    const good = await verifyPassword(f.data.password, u?.passwordHash ?? null);
    // A locked account gives the same answer as a wrong password, so the lock reveals nothing.
    if (!u || u.status === "deleted" || (u.lockedUntil && u.lockedUntil > new Date())) return fail(wrong);
    if (!good) {
      const n = u.failedLogins + 1;
      await db.update(users).set({ failedLogins: n % 8, lockedUntil: n >= 8 ? new Date(Date.now() + 15 * 60_000) : null }).where(eq(users.id, u.id));
      if (n >= 8) {
        await audit(u, "login.locked", "8 wrong passwords in a row");
        await queueEmail({ to: u.email, subject: "Sign-in paused on your account", heading: "We paused sign-in for 15 minutes",
          lines: ["Someone entered the wrong password 8 times. If that was not you, reset your password."], cta: { label: "Reset password", path: "/forgot-password" } });
        after(() => flushEmails());
      }
      return fail(wrong);
    }
    if (u.status === "suspended") return fail("This account is suspended. Please contact support.");
    await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
    const next = safeNext(f.data.next, u.role === "customer" ? "/account" : "/admin");
    if (u.totpEnabledAt) {
      await startSession(u, true);
      redirect(`/login/verify?next=${encodeURIComponent(next)}`);
    }
    await startSession(u);
    if (u.role !== "customer") await audit(u, "login");
    redirect(next);
  });
}

export async function verifyMfa(_: FormState, fd: FormData) {
  return guard(async () => {
    const s = await getPendingMfa();
    if (!s) redirect("/login");
    const u = s.user;
    if (!(await rateLimit(`mfa:${u.id}`, 6, 900))) { await endSession(); return fail(TOO_MANY); }
    const code = String(fd.get("code") || "").replace(/[\s-]/g, "").toUpperCase();
    let ok = false;
    if (/^\d{6}$/.test(code)) ok = await spendCode(u, code);
    else if (/^[A-Z0-9]{10}$/.test(code)) {
      ok = await db.transaction(async (tx) => {
        const [row] = await tx.select({ c: users.recoveryCodes }).from(users).where(eq(users.id, u.id)).for("update");
        const list: string[] = JSON.parse(row?.c || "[]");
        const left = list.filter((h) => h !== sha256(code));
        if (left.length === list.length) return false;
        await tx.update(users).set({ recoveryCodes: JSON.stringify(left) }).where(eq(users.id, u.id));
        return true;
      });
      if (ok) await audit(u, "login.recovery_code");
    }
    if (!ok) return fail("That code did not work. Check the time on your phone and try the newest code.");
    await db.delete(sessions).where(eq(sessions.id, s.session.id));
    await startSession(u);
    if (u.role !== "customer") await audit(u, "login", "with 2-step code");
    redirect(safeNext(fd.get("next"), u.role === "customer" ? "/account" : "/admin"));
  });
}

export async function logout() {
  await endSession();
  redirect("/");
}

export async function requestReset(_: FormState, fd: FormData) {
  return guard(async () => {
    const f = parse(z.object({ email: zEmail }), fd);
    if (f.bad) return f.bad;
    if (!(await rateLimit(`reset-ip:${await clientIp()}`, 40, 3600))) return fail(TOO_MANY);
    // The answer is the same whether or not the account exists.
    if (await rateLimit(`reset:${sha256(f.data.email)}`, 3, 3600)) {
      const [u] = await db.select().from(users).where(and(eq(users.email, f.data.email), eq(users.status, "active"))).limit(1);
      if (u) {
        const t = await issueToken(u.id, "reset", 30);
        await queueEmail({ to: u.email, subject: "Reset your password", heading: "Reset your password", lines: ["This link works once, for 30 minutes. If you did not ask for it, you can ignore this email."], cta: { label: "Choose a new password", path: `/reset-password?token=${t}` } });
        after(() => flushEmails());
      }
    }
    return done("If an account uses that email, a reset link is on its way.");
  });
}

export async function resetPassword(_: FormState, fd: FormData) {
  return guard(async () => {
    const f = parse(z.object({ token: z.string().min(20).max(100), password: zPassword }), fd);
    if (f.bad) return f.bad;
    if (!(await rateLimit(`reset-use:${await clientIp()}`, 40, 3600))) return fail(TOO_MANY);
    const [t] = await db.select().from(tokens).where(and(inArray(tokens.tokenHash, [linkHash(f.data.token), linkHash(f.data.token, "staff")]), eq(tokens.type, "reset"), gt(tokens.expiresAt, new Date()))).limit(1);
    if (!t) return fail("This link has expired or was already used. Please ask for a new one.");
    const emailed = t.tokenHash === linkHash(f.data.token);
    await db.delete(tokens).where(eq(tokens.id, t.id));
    await db.update(users).set({ passwordHash: await hashPassword(f.data.password), hasPassword: true, failedLogins: 0, lockedUntil: null, ...(emailed ? { emailVerifiedAt: sql`coalesce(email_verified_at, UTC_TIMESTAMP())` } : {}) }).where(eq(users.id, t.userId));
    await signOutEverywhere(t.userId);
    const [u] = await db.select().from(users).where(eq(users.id, t.userId));
    await audit(u!, "password.reset");
    await queueEmail({ to: u!.email, subject: "Your password was changed", heading: "Your password was changed", lines: ["You have been signed out on every device. If this was not you, contact us straight away."], cta: { label: "Contact support", path: "/support" } });
    after(() => flushEmails());
    redirect("/login?reset=1");
  });
}

export async function resendVerification(_: FormState) {
  return guard(async () => {
    const u = await getUser();
    if (!u) redirect("/login");
    if (u.emailVerifiedAt) return done("Your email is already confirmed.");
    if (!(await emailWorks())) return fail("We cannot send email yet. Please contact us instead.");
    if (!(await rateLimit(`verify:${u.id}`, 3, 3600))) return fail(TOO_MANY);
    await sendVerification(u);
    return done(`We sent a new link to ${u.email}.`);
  });
}

export async function confirmEmail(_: FormState, fd: FormData) {
  return guard(async () => {
    const to = String(fd.get("to") || "").toLowerCase();
    const [t] = await db.select().from(tokens).where(and(eq(tokens.tokenHash, linkHash(String(fd.get("token") || ""), to)), eq(tokens.type, to ? "email" : "verify"), gt(tokens.expiresAt, new Date()))).limit(1);
    if (!t) return fail("This link has expired. Sign in and ask for a new one from your account page.");
    await db.delete(tokens).where(eq(tokens.id, t.id));
    if (to) {
      const [u] = await db.select().from(users).where(and(eq(users.id, t.userId), eq(users.status, "active"))).limit(1);
      if (!u || !(await moveEmail(u, to, true))) return fail("Another account uses this email address now, so nothing was changed.");
      await signOutEverywhere(u.id, await currentSessionId());
      after(() => flushEmails());
      return done(`Done. Sign in with ${to} from now on.`);
    }
    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, t.userId));
    return done("Your email address is confirmed.");
  });
}
