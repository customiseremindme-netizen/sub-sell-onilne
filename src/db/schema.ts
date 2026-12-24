import { sql } from "drizzle-orm";
import {
  boolean, datetime, index, int, mysqlTable, primaryKey, text, mediumtext, tinyint, uniqueIndex, varchar,
} from "drizzle-orm/mysql-core";

// Conventions: money is integer paise. *Enc columns hold AES-256-GCM ciphertext (lib/crypto.ts).
// Status columns are short varchars typed in TypeScript, so adding a state needs no migration.

const id = () => int("id").autoincrement().primaryKey();
const now = (name = "created_at") => datetime(name).notNull().default(sql`CURRENT_TIMESTAMP`);

export type Role = "customer" | "staff" | "admin";
export type ProductType = "file" | "key" | "manual" | "membership";
export type Access = "number" | "email" | "link" | "code" | "file" | "membership";
export type OrderStatus = "pending" | "review" | "paid" | "partially_refunded" | "refunded" | "cancelled";
export type Fulfilment = "pending" | "awaiting_stock" | "awaiting_manual" | "delivered" | "revoked";
export type Provider = "razorpay" | "upi" | "demo" | "credit";

export const users = mysqlTable("users", {
  id: id(),
  email: varchar("email", { length: 191 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 20 }),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  /** False for people who bought without choosing a password. They can set one from their account or by email. */
  hasPassword: boolean("has_password").notNull().default(true),
  role: varchar("role", { length: 16 }).$type<Role>().notNull().default("customer"),
  status: varchar("status", { length: 16 }).$type<"active" | "suspended" | "deleted">().notNull().default("active"),
  emailVerifiedAt: datetime("email_verified_at"),
  totpSecretEnc: varchar("totp_secret_enc", { length: 255 }),
  totpEnabledAt: datetime("totp_enabled_at"),
  totpLastStep: int("totp_last_step"),
  recoveryCodes: text("recovery_codes"),
  referralCode: varchar("referral_code", { length: 16 }).notNull(),
  referredById: int("referred_by_id"),
  failedLogins: int("failed_logins").notNull().default(0),
  lockedUntil: datetime("locked_until"),
  createdAt: now(),
}, (t) => [uniqueIndex("users_email").on(t.email), uniqueIndex("users_referral").on(t.referralCode), index("users_referred").on(t.referredById)]);

export const sessions = mysqlTable("sessions", {
  id: id(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  userId: int("user_id").notNull(),
  mfaPending: boolean("mfa_pending").notNull().default(false),
  ip: varchar("ip", { length: 45 }),
  userAgent: varchar("user_agent", { length: 255 }),
  createdAt: now(),
  lastSeenAt: now("last_seen_at"),
  expiresAt: datetime("expires_at").notNull(),
}, (t) => [uniqueIndex("sessions_token").on(t.tokenHash), index("sessions_user").on(t.userId)]);

export const tokens = mysqlTable("tokens", {
  id: id(),
  userId: int("user_id").notNull(),
  type: varchar("type", { length: 16 }).$type<"verify" | "reset" | "email">().notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  expiresAt: datetime("expires_at").notNull(),
  createdAt: now(),
}, (t) => [uniqueIndex("tokens_hash").on(t.tokenHash), index("tokens_user").on(t.userId)]);

export const rateLimits = mysqlTable("rate_limits", {
  key: varchar("key", { length: 191 }).primaryKey(),
  count: int("count").notNull(),
  resetAt: datetime("reset_at").notNull(),
});

export const categories = mysqlTable("categories", {
  id: id(),
  slug: varchar("slug", { length: 80 }).notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  description: varchar("description", { length: 255 }),
  sort: int("sort").notNull().default(0),
}, (t) => [uniqueIndex("categories_slug").on(t.slug)]);

export const products = mysqlTable("products", {
  id: id(),
  slug: varchar("slug", { length: 120 }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  tagline: varchar("tagline", { length: 200 }).notNull().default(""),
  description: mediumtext("description").notNull(),
  type: varchar("type", { length: 16 }).$type<ProductType>().notNull(),
  categoryId: int("category_id"),
  accent: varchar("accent", { length: 16 }).notNull().default("plum"),
  image: varchar("image", { length: 120 }),
  status: varchar("status", { length: 16 }).$type<"draft" | "active" | "archived">().notNull().default("draft"),
  featured: boolean("featured").notNull().default(false),
  inMembership: boolean("in_membership").notNull().default(false),
  /** For "manual" products: what to ask the buyer at checkout, e.g. "Email to activate on". */
  activationPrompt: varchar("activation_prompt", { length: 160 }),
  /** Where the plan ends up: on the buyer's number, email, or as a link or code they redeem. */
  access: varchar("access", { length: 16 }).$type<Access>(),
  deliveryTime: varchar("delivery_time", { length: 60 }),
  howTo: mediumtext("how_to"),
  important: mediumtext("important"),
  /** Where and how the shop buys it. Private: never send it to a customer. */
  supplierNote: varchar("supplier_note", { length: 500 }),
  createdAt: now(),
  updatedAt: now("updated_at"),
}, (t) => [uniqueIndex("products_slug").on(t.slug), index("products_status").on(t.status), index("products_category").on(t.categoryId)]);

export const variants = mysqlTable("variants", {
  id: id(),
  productId: int("product_id").notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  pricePaise: int("price_paise").notNull(),
  comparePaise: int("compare_paise"),
  /** What the shop pays its supplier for one. Private: never send it to a customer. */
  costPaise: int("cost_paise"),
  /** Null means the purchase never expires. */
  durationDays: int("duration_days"),
  warrantyDays: int("warranty_days").notNull().default(0),
  maxPerOrder: int("max_per_order").notNull().default(1),
  sort: int("sort").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [index("variants_product").on(t.productId)]);

export const productFiles = mysqlTable("product_files", {
  id: id(),
  productId: int("product_id").notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  storedName: varchar("stored_name", { length: 80 }).notNull(),
  size: int("size").notNull(),
  downloads: int("downloads").notNull().default(0),
  createdAt: now(),
}, (t) => [index("files_product").on(t.productId)]);

export const licenseKeys = mysqlTable("license_keys", {
  id: id(),
  variantId: int("variant_id").notNull(),
  valueEnc: text("value_enc").notNull(),
  valueHash: varchar("value_hash", { length: 64 }).notNull(),
  status: varchar("status", { length: 16 }).$type<"available" | "sold" | "revoked">().notNull().default("available"),
  orderItemId: int("order_item_id"),
  createdAt: now(),
  soldAt: datetime("sold_at"),
}, (t) => [
  uniqueIndex("keys_unique").on(t.variantId, t.valueHash),
  index("keys_stock").on(t.variantId, t.status),
  index("keys_item").on(t.orderItemId),
]);

export const coupons = mysqlTable("coupons", {
  id: id(),
  code: varchar("code", { length: 32 }).notNull(),
  type: varchar("type", { length: 8 }).$type<"percent" | "flat">().notNull(),
  /** Whole percent, or paise for flat coupons. */
  value: int("value").notNull(),
  minPaise: int("min_paise").notNull().default(0),
  maxDiscountPaise: int("max_discount_paise"),
  usageLimit: int("usage_limit"),
  perUser: int("per_user").notNull().default(1),
  usedCount: int("used_count").notNull().default(0),
  startsAt: datetime("starts_at"),
  endsAt: datetime("ends_at"),
  active: boolean("active").notNull().default(true),
  createdAt: now(),
}, (t) => [uniqueIndex("coupons_code").on(t.code)]);

export const orders = mysqlTable("orders", {
  id: id(),
  number: varchar("number", { length: 20 }).notNull(),
  userId: int("user_id").notNull(),
  status: varchar("status", { length: 24 }).$type<OrderStatus>().notNull().default("pending"),
  email: varchar("email", { length: 191 }).notNull(),
  subtotalPaise: int("subtotal_paise").notNull(),
  discountPaise: int("discount_paise").notNull().default(0),
  creditPaise: int("credit_paise").notNull().default(0),
  /** What the buyer pays through the provider: subtotal - discount - credit. */
  totalPaise: int("total_paise").notNull(),
  taxPaise: int("tax_paise").notNull().default(0),
  taxRate: int("tax_rate").notNull().default(0),
  couponId: int("coupon_id"),
  couponCode: varchar("coupon_code", { length: 32 }),
  referrerId: int("referrer_id"),
  provider: varchar("provider", { length: 16 }).$type<Provider>().notNull(),
  providerOrderId: varchar("provider_order_id", { length: 64 }),
  providerPaymentId: varchar("provider_payment_id", { length: 64 }),
  utr: varchar("utr", { length: 40 }),
  billingName: varchar("billing_name", { length: 120 }).notNull(),
  billingPhone: varchar("billing_phone", { length: 20 }),
  billingState: varchar("billing_state", { length: 60 }),
  billingGstin: varchar("billing_gstin", { length: 15 }),
  invoiceNo: varchar("invoice_no", { length: 32 }),
  /** Sent back through the payment provider, and returned as store credit. */
  refundedPaise: int("refunded_paise").notNull().default(0),
  refundedCreditPaise: int("refunded_credit_paise").notNull().default(0),
  adminNote: varchar("admin_note", { length: 500 }),
  ip: varchar("ip", { length: 45 }),
  termsAcceptedAt: datetime("terms_accepted_at").notNull(),
  createdAt: now(),
  expiresAt: datetime("expires_at").notNull(),
  paidAt: datetime("paid_at"),
}, (t) => [
  uniqueIndex("orders_number").on(t.number),
  uniqueIndex("orders_provider_payment").on(t.provider, t.providerPaymentId),
  uniqueIndex("orders_utr").on(t.utr),
  index("orders_provider_order").on(t.providerOrderId),
  index("orders_user").on(t.userId),
  index("orders_status").on(t.status, t.createdAt),
  index("orders_paid").on(t.paidAt),
]);

export const orderItems = mysqlTable("order_items", {
  id: id(),
  orderId: int("order_id").notNull(),
  productId: int("product_id").notNull(),
  variantId: int("variant_id").notNull(),
  productName: varchar("product_name", { length: 120 }).notNull(),
  variantName: varchar("variant_name", { length: 80 }).notNull(),
  type: varchar("type", { length: 16 }).$type<ProductType>().notNull(),
  qty: int("qty").notNull(),
  unitPaise: int("unit_paise").notNull(),
  /** Supplier cost at the time of sale. Private, like variants.costPaise. */
  costPaise: int("cost_paise"),
  durationDays: int("duration_days"),
  warrantyDays: int("warranty_days").notNull().default(0),
  activationInput: varchar("activation_input", { length: 255 }),
  deliveryEnc: text("delivery_enc"),
  fulfilment: varchar("fulfilment", { length: 20 }).$type<Fulfilment>().notNull().default("pending"),
  deliveredAt: datetime("delivered_at"),
}, (t) => [index("items_order").on(t.orderId), index("items_product").on(t.productId), index("items_fulfilment").on(t.fulfilment)]);

/** What a customer currently owns. One row per purchase; renewals stack end to end. */
export const grants = mysqlTable("grants", {
  id: id(),
  userId: int("user_id").notNull(),
  productId: int("product_id").notNull(),
  variantId: int("variant_id").notNull(),
  orderItemId: int("order_item_id").notNull(),
  type: varchar("type", { length: 16 }).$type<ProductType>().notNull(),
  startsAt: datetime("starts_at").notNull(),
  endsAt: datetime("ends_at"),
  status: varchar("status", { length: 16 }).$type<"active" | "expired" | "revoked">().notNull().default("active"),
  reminded: tinyint("reminded").notNull().default(0),
  createdAt: now(),
}, (t) => [index("grants_user").on(t.userId, t.status), index("grants_end").on(t.status, t.endsAt), uniqueIndex("grants_item").on(t.orderItemId)]);

export const creditLedger = mysqlTable("credit_ledger", {
  id: id(),
  userId: int("user_id").notNull(),
  amountPaise: int("amount_paise").notNull(),
  reason: varchar("reason", { length: 200 }).notNull(),
  orderId: int("order_id"),
  createdAt: now(),
}, (t) => [index("credit_user").on(t.userId), index("credit_order").on(t.orderId)]);

export const reviews = mysqlTable("reviews", {
  id: id(),
  productId: int("product_id").notNull(),
  userId: int("user_id").notNull(),
  rating: tinyint("rating").notNull(),
  body: varchar("body", { length: 1000 }).notNull(),
  status: varchar("status", { length: 16 }).$type<"pending" | "published" | "hidden">().notNull().default("pending"),
  createdAt: now(),
}, (t) => [uniqueIndex("reviews_once").on(t.productId, t.userId), index("reviews_status").on(t.status)]);

export const tickets = mysqlTable("tickets", {
  id: id(),
  number: varchar("number", { length: 16 }).notNull(),
  userId: int("user_id"),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 191 }).notNull(),
  orderId: int("order_id"),
  category: varchar("category", { length: 24 }).notNull(),
  subject: varchar("subject", { length: 160 }).notNull(),
  status: varchar("status", { length: 16 }).$type<"open" | "answered" | "closed">().notNull().default("open"),
  createdAt: now(),
  updatedAt: now("updated_at"),
}, (t) => [uniqueIndex("tickets_number").on(t.number), index("tickets_user").on(t.userId), index("tickets_status").on(t.status, t.updatedAt)]);

export const ticketMessages = mysqlTable("ticket_messages", {
  id: id(),
  ticketId: int("ticket_id").notNull(),
  userId: int("user_id"),
  isStaff: boolean("is_staff").notNull().default(false),
  body: text("body").notNull(),
  createdAt: now(),
}, (t) => [index("messages_ticket").on(t.ticketId)]);

export const pages = mysqlTable("pages", {
  slug: varchar("slug", { length: 60 }).primaryKey(),
  title: varchar("title", { length: 120 }).notNull(),
  body: mediumtext("body").notNull(),
  updatedAt: now("updated_at"),
});

export const faqs = mysqlTable("faqs", {
  id: id(),
  question: varchar("question", { length: 200 }).notNull(),
  answer: text("answer").notNull(),
  sort: int("sort").notNull().default(0),
});

export const settings = mysqlTable("settings", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: text("value").notNull(),
});

export const counters = mysqlTable("counters", {
  name: varchar("name", { length: 40 }).primaryKey(),
  value: int("value").notNull().default(0),
});

export const emails = mysqlTable("emails", {
  id: id(),
  to: varchar("to_address", { length: 191 }).notNull(),
  subject: varchar("subject", { length: 200 }).notNull(),
  html: mediumtext("html").notNull(),
  text: mediumtext("text_body").notNull(),
  status: varchar("status", { length: 16 }).$type<"queued" | "sent" | "failed" | "not_configured">().notNull().default("queued"),
  attempts: int("attempts").notNull().default(0),
  nextAttemptAt: now("next_attempt_at"),
  lastError: varchar("last_error", { length: 300 }),
  createdAt: now(),
  sentAt: datetime("sent_at"),
}, (t) => [index("emails_queue").on(t.status, t.nextAttemptAt)]);

export const webhookEvents = mysqlTable("webhook_events", {
  provider: varchar("provider", { length: 16 }).notNull(),
  eventId: varchar("event_id", { length: 80 }).notNull(),
  type: varchar("type", { length: 60 }).notNull(),
  receivedAt: now("received_at"),
}, (t) => [primaryKey({ columns: [t.provider, t.eventId] })]);

export const auditLogs = mysqlTable("audit_logs", {
  id: id(),
  userId: int("user_id"),
  actor: varchar("actor", { length: 191 }).notNull(),
  action: varchar("action", { length: 80 }).notNull(),
  detail: varchar("detail", { length: 500 }).notNull().default(""),
  ip: varchar("ip", { length: 45 }),
  createdAt: now(),
}, (t) => [index("audit_time").on(t.createdAt), index("audit_user").on(t.userId)]);

export const jobRuns = mysqlTable("job_runs", {
  id: id(),
  startedAt: now("started_at"),
  ms: int("ms").notNull(),
  ok: boolean("ok").notNull(),
  summary: varchar("summary", { length: 500 }).notNull(),
}, (t) => [index("jobs_time").on(t.startedAt)]);
