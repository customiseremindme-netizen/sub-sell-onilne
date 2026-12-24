import { and, eq, sql } from "drizzle-orm";
import { db, orders, tickets, users } from "@/db";
import { audit } from "./auth";
import { checkTotp, decrypt, verifyPassword } from "./crypto";
import { fail, type FormState } from "./form";
import { queueEmail } from "./mail";
import { clearLimit, rateLimit, TOO_MANY } from "./ratelimit";

type User = typeof users.$inferSelect;

/** Sensitive changes ask for the password again, so an unlocked screen is not enough. Returns the problem, or null. */
export async function confirmPassword(u: User, fd: FormData, field = "current"): Promise<NonNullable<FormState> | null> {
  if (!(await rateLimit(`confirm:${u.id}`, 10, 900))) return fail(TOO_MANY);
  if (!u.hasPassword) return fail("Choose a password first, at the top of the Security page.");
  if (!(await verifyPassword(String(fd.get(field) || ""), u.passwordHash))) return fail("Please check the highlighted fields.", { [field]: "That is not your current password." });
  await clearLimit(`confirm:${u.id}`); // only wrong passwords add up, so setting up the whole shop at once is fine
  return null;
}

/** Checks a code from the person's authenticator app and uses it up. */
export async function spendCode(u: User, typed: unknown) {
  const code = String(typed || "").replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code) || !u.totpSecretEnc) return false;
  const step = checkTotp(decrypt(u.totpSecretEnc), code, u.totpLastStep);
  if (step === null) return false;
  // The condition makes each code single-use even if two requests arrive together.
  const [r] = (await db.execute(sql`UPDATE users SET totp_last_step = ${step} WHERE id = ${u.id} AND (totp_last_step IS NULL OR totp_last_step < ${step})`)) as unknown as [{ affectedRows: number }];
  return r.affectedRows === 1;
}

/** True when the database refused a value because someone else already has it. */
export const duplicate = (e: unknown) => JSON.stringify([(e as { code?: string }).code, (e as { cause?: { code?: string } }).cause?.code]).includes("ER_DUP_ENTRY");

/** Gives a person a new sign-in email and points their orders and messages to it. Returns false when someone else uses it. */
export async function moveEmail(u: User, email: string, proven: boolean, why = "") {
  try { await db.update(users).set({ email, emailVerifiedAt: proven ? new Date() : null }).where(eq(users.id, u.id)); } catch (e) { if (duplicate(e)) return false; throw e; }
  await db.update(orders).set({ email }).where(and(eq(orders.userId, u.id), eq(orders.email, u.email)));
  await db.update(tickets).set({ email }).where(and(eq(tickets.userId, u.id), eq(tickets.email, u.email)));
  await queueEmail({ to: u.email, subject: "Your sign-in email was changed", heading: "Your sign-in email was changed", lines: [`${why}${why && " "}If you did not ask for this, contact us now.`], cta: { label: "Contact support", path: "/support" } });
  await audit(u, "email.change", `to ${email}`);
  return true;
}
