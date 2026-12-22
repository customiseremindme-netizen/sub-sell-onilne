import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, pool, sessions, users } from "../src/db";
import { hashPassword, randomCode } from "../src/lib/crypto";

// npm run admin:create -- you@example.com "Your Name"
// Creates an administrator, or promotes an existing account and gives it a new password.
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
  console.log(`Administrator ready.\n  Email:    ${address}\n  Password: ${process.env.ADMIN_PASSWORD ? "(from ADMIN_PASSWORD)" : password}\nSign in at /login. You will be asked to turn on 2-step sign-in before the admin area opens.`);
}
main().catch((e) => { console.error((e as Error).message); process.exitCode = 1; }).finally(() => pool.end());
