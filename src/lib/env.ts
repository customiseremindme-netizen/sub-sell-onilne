import path from "node:path";

const isProd = process.env.NODE_ENV === "production";
export const APP_URL = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
export const IS_HTTPS = APP_URL.startsWith("https://");
const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(APP_URL);

/** Simulated payments give away goods for free, so they can never run on a public address. */
export const DEMO_PAYMENTS = process.env.DEMO_PAYMENTS === "true" && (!isProd || isLocal);

export const STORAGE_DIR = path.resolve(/* turbopackIgnore: true */ process.env.STORAGE_DIR || "./storage");

/** Used only when nothing is connected in the admin area. Read them through lib/connect.ts. */
export const RAZORPAY = {
  keyId: process.env.RAZORPAY_KEY_ID || "",
  keySecret: process.env.RAZORPAY_KEY_SECRET || "",
  webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || "",
};

export const SMTP = {
  host: process.env.SMTP_HOST || "",
  port: Number(process.env.SMTP_PORT || 465),
  user: process.env.SMTP_USER || "",
  pass: process.env.SMTP_PASS || "",
  from: process.env.MAIL_FROM || "",
};
