import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";

// Tests wipe their database, so they only ever run against one whose name ends in "_test".
const url = process.env.TEST_DATABASE_URL || "mysql://subsell:devpass@127.0.0.1:3306/subsell_test";
if (!new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must name a database that ends in _test.");
Object.assign(process.env, {
  DATABASE_URL: url, APP_URL: "http://localhost:3000", ENCRYPTION_KEY: randomBytes(32).toString("base64"), CRON_SECRET: "test-cron-secret-that-is-long-enough", STORAGE_DIR: path.join(tmpdir(), "subsell-test-storage"),
  RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "test-key-secret", RAZORPAY_WEBHOOK_SECRET: "test-webhook-secret", SMTP_HOST: "", INTERNAL_CRON: "false",
});
