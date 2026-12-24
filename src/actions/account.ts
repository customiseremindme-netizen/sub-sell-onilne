"use server";
import { and, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, grants, orderItems, orders, reviews, sessions, tokens, users } from "@/db";
import { audit, clientIp, currentSessionId, endSession, issueToken, requireUser, signOutEverywhere } from "@/lib/auth";
import { confirmPassword, moveEmail, spendCode } from "@/lib/confirm";
import { smtp } from "@/lib/connect";
import { checkTotp, decrypt, encrypt, hashPassword, newTotpSecret, randomCode, sha256 } from "@/lib/crypto";
import { done, fail, guard, parse, zEmail, zId, zName, zPassword, zPhone, type FormState } from "@/lib/form";
import { flushEmails, queueEmail } from "@/lib/mail";
import { itemKeys } from "@/lib/orders";
import { rateLimit, TOO_MANY } from "@/lib/ratelimit";

export async function updateProfile(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser();
    const f = parse(z.object({ name: zName, phone: zPhone }), fd);
    if (f.bad) return f.bad;
    await db.update(users).set(f.data).where(eq(users.id, u.id));
    revalidatePath("/account", "layout");
    return done();
  });
}

/** The new address has to prove itself with a link. Only the owner of a shop that cannot send email yet may skip that. */
export async function changeEmail(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/profile"), wrong = (email: string) => fail("Please check the highlighted fields.", { email });
    const f = parse(z.object({ email: zEmail }), fd);
    if (f.bad) return f.bad;
    const { email } = f.data;
    if (email === u.email) return wrong("This is already your email address.");
    const bad = await confirmPassword(u, fd);
    if (bad) return bad;
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (taken) return wrong("Another account uses this email address.");
    if (!(await smtp()).ready) {
      if (u.role !== "admin") return fail("We cannot send a link to the new address right now. Please contact support to change it.");
      if (u.totpEnabledAt && !(await spendCode(u, fd.get("code")))) return fail("Please check the highlighted fields.", { code: "That code did not work. Enter the newest code from your app." });
      if (!(await moveEmail(u, email, false))) return wrong("Another account uses this email address.");
      revalidatePath("/account", "layout");
      return done(`Changed. Sign in with ${email} from now on.`);
    }
    const t = await issueToken(u.id, "email", 60, email);
    await queueEmail({ to: email, subject: "Confirm your new email address", heading: "Confirm your new email address", lines: ["You asked to sign in with this address from now on. The link works once, for 1 hour. If you did not ask for this, ignore this email."], cta: { label: "Use this address", path: `/verify-email?token=${t}&to=${encodeURIComponent(email)}` } });
    after(() => flushEmails());
    return done(`We sent a link to ${email}. Your email changes when you open it.`);
  });
}

/** For people who bought without a password. Their session is the proof; everyone else must type the old one. */
export async function setFirstPassword(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security");
    if (u.hasPassword) return fail("You already have a password. Change it on the security page.");
    const f = parse(z.object({ password: zPassword }), fd);
    if (f.bad) return f.bad;
    await db.update(users).set({ passwordHash: await hashPassword(f.data.password), hasPassword: true }).where(and(eq(users.id, u.id), eq(users.hasPassword, false)));
    await db.delete(tokens).where(and(eq(tokens.userId, u.id), eq(tokens.type, "reset")));
    await signOutEverywhere(u.id, await currentSessionId());
    await audit(u, "password.set");
    revalidatePath("/account", "layout");
    return done("Password saved. Use it with your email to sign in on any device.");
  });
}

export async function changePassword(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security"), bad = await confirmPassword(u, fd);
    if (bad) return bad;
    const f = parse(z.object({ password: zPassword }), fd);
    if (f.bad) return f.bad;
    await db.update(users).set({ passwordHash: await hashPassword(f.data.password), hasPassword: true }).where(eq(users.id, u.id));
    await db.delete(tokens).where(and(eq(tokens.userId, u.id), eq(tokens.type, "reset")));
    await signOutEverywhere(u.id, await currentSessionId());
    await audit(u, "password.change");
    await queueEmail({ to: u.email, subject: "Your password was changed", heading: "Your password was changed", lines: ["Your other devices have been signed out. If this was not you, reset your password now."], cta: { label: "Reset password", path: "/forgot-password" } });
    after(() => flushEmails());
    return done("Password changed. Your other devices have been signed out.");
  });
}

export async function startTotp(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security"), bad = await confirmPassword(u, fd);
    if (bad) return bad;
    if (u.totpEnabledAt) return fail("2-step sign-in is already on.");
    await db.update(users).set({ totpSecretEnc: encrypt(newTotpSecret()), totpLastStep: null }).where(eq(users.id, u.id));
    revalidatePath("/account/security");
    return done("Scan the code with your authenticator app.");
  });
}

export async function confirmTotp(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security");
    if (u.totpEnabledAt || !u.totpSecretEnc) return fail("Start again from the first step.");
    if (!(await rateLimit(`totp-setup:${u.id}`, 10, 900))) return fail(TOO_MANY);
    const step = checkTotp(decrypt(u.totpSecretEnc), String(fd.get("code") || "").replace(/\s/g, ""), null);
    if (step === null) return fail("Please check the highlighted fields.", { code: "That code did not match. Enter the newest code from your app." });
    const codes = Array.from({ length: 8 }, () => randomCode(10));
    await db.update(users).set({ totpEnabledAt: new Date(), totpLastStep: step, recoveryCodes: JSON.stringify(codes.map(sha256)) }).where(eq(users.id, u.id));
    await signOutEverywhere(u.id, await currentSessionId());
    await audit(u, "2fa.on");
    await queueEmail({ to: u.email, subject: "2-step sign-in is on", heading: "2-step sign-in is on", lines: ["From now on you need a code from your authenticator app to sign in."], cta: { label: "Security settings", path: "/account/security" } });
    after(() => flushEmails());
    return done("2-step sign-in is on.", { codes: codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`) });
  });
}

export async function disableTotp(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security"), bad = await confirmPassword(u, fd);
    if (bad) return bad;
    await db.update(users).set({ totpEnabledAt: null, totpSecretEnc: null, recoveryCodes: null, totpLastStep: null }).where(eq(users.id, u.id));
    await audit(u, "2fa.off");
    await queueEmail({ to: u.email, subject: "2-step sign-in is off", heading: "2-step sign-in was turned off", lines: ["If this was not you, change your password now."], cta: { label: "Security settings", path: "/account/security" } });
    after(() => flushEmails());
    revalidatePath("/account/security");
    return done("2-step sign-in is off.");
  });
}

export async function revokeSessions(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security");
    const one = Number(fd.get("id"));
    if (one) await db.delete(sessions).where(and(eq(sessions.id, one), eq(sessions.userId, u.id)));
    else await signOutEverywhere(u.id, await currentSessionId());
    revalidatePath("/account/security");
    return done("Signed out.");
  });
}

/** Keys and delivery notes are decrypted only when their owner asks to see them. */
export async function revealItem(itemId: number): Promise<{ keys?: string[]; note?: string; error?: string }> {
  const u = await requireUser();
  if (!(await rateLimit(`reveal:${u.id}`, 60, 3600))) return { error: TOO_MANY };
  const [r] = await db.select({ it: orderItems }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.id, Number(itemId) || 0), eq(orders.userId, u.id), eq(orderItems.fulfilment, "delivered"))).limit(1);
  if (!r) return { error: "This item is not available." };
  await audit(u, "item.reveal", `Item ${r.it.id}: ${r.it.productName}`);
  if (r.it.type === "key") return { keys: await itemKeys(r.it.id) };
  return { note: r.it.deliveryEnc ? decrypt(r.it.deliveryEnc) : "" };
}

export async function submitReview(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser();
    const f = parse(z.object({ productId: zId, rating: z.coerce.number().int().min(1, "Choose a rating.").max(5), body: z.string().trim().min(10, "Write at least 10 characters.").max(1000) }), fd);
    if (f.bad) return f.bad;
    const [bought] = await db.select({ id: grants.id }).from(grants).where(and(eq(grants.userId, u.id), eq(grants.productId, f.data.productId), ne(grants.status, "revoked"))).limit(1);
    if (!bought) return fail("Only customers who bought this product can review it.");
    await db.insert(reviews).values({ ...f.data, userId: u.id }).onDuplicateKeyUpdate({ set: { rating: f.data.rating, body: f.data.body, status: "pending" } });
    return done("Thanks. Your review will appear once we have checked it.");
  });
}

/** Removes personal data but keeps invoices, which Indian tax law requires sellers to retain. */
export async function deleteAccount(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/security"), bad = await confirmPassword(u, fd);
    if (bad) return bad;
    if (u.role !== "customer") return fail("Staff accounts must be removed by an administrator.");
    const [open] = await db.select({ id: orders.id }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(eq(orders.userId, u.id), isNotNull(orders.paidAt), inArray(orderItems.fulfilment, ["awaiting_stock", "awaiting_manual"]))).limit(1);
    if (open) return fail("You have an order we have not delivered yet. Please wait for it, or contact support.");
    await db.update(users).set({ status: "deleted", email: `deleted-${u.id}@invalid`, name: "Deleted customer", phone: null, passwordHash: "x", totpSecretEnc: null, totpEnabledAt: null, recoveryCodes: null, emailVerifiedAt: null }).where(eq(users.id, u.id));
    await db.update(reviews).set({ status: "hidden" }).where(eq(reviews.userId, u.id));
    await db.delete(tokens).where(eq(tokens.userId, u.id));
    await audit({ id: u.id, email: `deleted-${u.id}` }, "account.delete", `from ${await clientIp()}`);
    await queueEmail({ to: u.email, subject: "Your account is deleted", heading: "Your account is deleted", lines: ["We have removed your personal details. We keep past invoices for as long as tax law requires."] });
    after(() => flushEmails());
    await signOutEverywhere(u.id);
    await endSession();
    redirect("/?deleted=1");
  });
}
