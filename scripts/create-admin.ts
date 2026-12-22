import "dotenv/config";
import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, pool, sessions, tokens, users } from "../src/db";
import { hashPassword, newToken, randomCode, sha256 } from "../src/lib/crypto";

// npm run admin:create -- you@example.com "Your Name"
// Creates an administrator, or promotes an existing account and locks its old password.
// Prints a one-time link to choose the password, so that it never shows up in a terminal or a chat.
async function main() {
  const [email, name = "Store owner"] = process.argv.slice(2);
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Usage: npm run admin:create -- you@example.com "Your Name"');
  const address = email.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString("base64url");
  const passwordHash = await hashPassword(password);
  const [old] = await db.select().from(users).where(eq(users.email, address)).limit(1);
  if (old) {
    await db.update(users).set({ role: "admin", status: "active", passwordHash, hasPassword: true, failedLogins: 0, lockedUntil: null }).where(eq(users.id, old.id));
    await db.delete(sessions).where(eq(sessions.userId, old.id));
  } else {
    await db.insert(users).values({ email: address, name, passwordHash, role: "admin", emailVerifiedAt: new Date(), referralCode: randomCode(8) });
  }
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, address)).limit(1);
  await db.delete(tokens).where(and(eq(tokens.userId, u!.id), eq(tokens.type, "reset")));
  let how = "  Password: (from ADMIN_PASSWORD). Sign in at /login.";
  if (!process.env.ADMIN_PASSWORD) {
    const token = newToken();
    await db.insert(tokens).values({ userId: u!.id, type: "reset", tokenHash: sha256(token), expiresAt: new Date(Date.now() + 48 * 3600_000) });
    how = `  Choose your password here. The link works once, for 48 hours:\n  ${(process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "")}/reset-password?token=${token}`;
  }
  console.log(`Administrator ready.\n  Email:    ${address}\n${how}\nYou will be asked to turn on 2-step sign-in before the admin area opens.`);
}
main().catch((e) => { console.error((e as Error).message); process.exitCode = 1; }).finally(() => pool.end());
