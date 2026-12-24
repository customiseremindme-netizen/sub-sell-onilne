import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import {
  categories, coupons, creditLedger, db, grants, licenseKeys, orderItems, orders, products, users, variants,
  type DB, type OrderStatus, type Provider, type Tx,
} from "@/db";
import { decrypt, encrypt, randomCode } from "./crypto";
import { addDays, day, rupees } from "./format";
import { alertAdmin, queueEmail, queuePush } from "./mail";
import { couponDiscount, totals } from "./pricing";
import { getSettings } from "./settings";

export type CartLine = [variantId: number, qty: number];
type User = typeof users.$inferSelect;
export class UserError extends Error {}

const affected = (r: unknown) => (r as [{ affectedRows: number }])[0].affectedRows;
const num = (v: unknown) => Number(v ?? 0);

// ---- Stock --------------------------------------------------------------------------------------

/** Keys that can still be sold: unsold keys minus those already promised to orders. */
export async function stockFor(variantIds: number[], excludeOrder = 0, tx: DB = db) {
  const out = new Map<number, number>();
  if (!variantIds.length) return out;
  const free = await tx.select({ v: licenseKeys.variantId, n: sql<number>`count(*)` }).from(licenseKeys)
    .where(and(inArray(licenseKeys.variantId, variantIds), eq(licenseKeys.status, "available"))).groupBy(licenseKeys.variantId);
  const held = await tx.select({ v: orderItems.variantId, n: sql<number>`sum(${orderItems.qty})` }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inArray(orderItems.variantId, variantIds), eq(orderItems.type, "key"), ne(orders.id, excludeOrder),
      or(eq(orders.status, "review"), and(eq(orders.status, "pending"), gt(orders.expiresAt, new Date())),
        eq(orderItems.fulfilment, "awaiting_stock"))))
    .groupBy(orderItems.variantId);
  for (const id of variantIds) out.set(id, 0);
  for (const r of free) out.set(r.v, num(r.n));
  for (const r of held) out.set(r.v, Math.max(0, (out.get(r.v) ?? 0) - num(r.n)));
  return out;
}

export async function creditBalance(userId: number, tx: DB = db) {
  const [r] = await tx.select({ n: sql<number>`coalesce(sum(${creditLedger.amountPaise}), 0)` }).from(creditLedger).where(eq(creditLedger.userId, userId));
  return Math.max(0, num(r?.n));
}

// ---- Quote --------------------------------------------------------------------------------------

async function hasPaidOrder(userId: number, tx: DB) {
  const [r] = await tx.select({ id: orders.id }).from(orders).where(and(eq(orders.userId, userId), isNotNull(orders.paidAt))).limit(1);
  return Boolean(r);
}

export async function quote(cart: CartLine[], user: User | null, opts: { coupon?: string; useCredit?: boolean; referrerId?: number | null } = {}, tx: DB = db) {
  const s = await getSettings();
  const ids = cart.map(([id]) => id);
  const rows = ids.length
    ? await tx.select({ v: variants, p: products, cat: categories.slug }).from(variants).innerJoin(products, eq(products.id, variants.productId)).leftJoin(categories, eq(categories.id, products.categoryId))
        .where(and(inArray(variants.id, ids), eq(variants.active, true), eq(products.status, "active")))
    : [];
  const stock = await stockFor(rows.filter((r) => r.p.type === "key").map((r) => r.v.id), 0, tx);
  const problems: string[] = [];
  const lines = cart.flatMap(([id, wanted]) => {
    const r = rows.find((x) => x.v.id === id);
    if (!r) { problems.push("An item in your cart is no longer sold and was left out."); return []; }
    const cap = r.p.type === "file" || r.p.type === "membership" ? 1 : Math.max(1, r.v.maxPerOrder);
    const left = r.p.type === "key" ? stock.get(id)! : Infinity;
    if (left < 1) { problems.push(`${r.p.name} (${r.v.name}) is sold out.`); return []; }
    const qty = Math.min(wanted, cap, left);
    if (qty < wanted) problems.push(`${r.p.name}: quantity reduced to ${qty}, the most available per order right now.`);
    return [{ variant: r.v, product: r.p, cat: r.cat, qty, max: Math.min(cap, left), unitPaise: r.v.pricePaise }];
  });
  const subtotal = lines.reduce((a, l) => a + l.unitPaise * l.qty, 0);

  let discount = 0, coupon: typeof coupons.$inferSelect | null = null, couponError = "", referrerId: number | null = null, discountLabel = "";
  if (opts.coupon) {
    const now = new Date();
    const [c] = await tx.select().from(coupons).where(eq(coupons.code, opts.coupon.trim().toUpperCase())).limit(1);
    if (!c || !c.active || (c.startsAt && c.startsAt > now) || (c.endsAt && c.endsAt < now)) couponError = "This code is not valid.";
    else if (c.usageLimit !== null && c.usedCount >= c.usageLimit) couponError = "This code has been fully used.";
    else if (subtotal < c.minPaise) couponError = `This code needs an order of ${rupees(c.minPaise)} or more.`;
    else {
      if (user) {
        const [u] = await tx.select({ n: sql<number>`count(*)` }).from(orders)
          .where(and(eq(orders.userId, user.id), eq(orders.couponId, c.id), ne(orders.status, "cancelled")));
        if (num(u?.n) >= c.perUser) couponError = "You have already used this code.";
      }
      if (!couponError) { coupon = c; discount = couponDiscount(c, subtotal); discountLabel = `Code ${c.code}`; }
    }
  }
  const friend = user ? user.referredById : opts.referrerId;
  if (friend && s.referralEnabled && !(user && (await hasPaidOrder(user.id, tx)))) {
    referrerId = friend; // the referrer is rewarded even if the buyer picks a coupon instead
    if (!coupon) { discount = Math.floor((subtotal * s.referralDiscountPercent) / 100); discountLabel = "Friend's referral"; }
  }
  // Different products together. The best single offer applies; offers never add up.
  if (s.comboPercent > 0 && !coupon && new Set(lines.map((l) => l.product.id)).size >= s.comboMin) {
    const combo = Math.floor((subtotal * s.comboPercent) / 100);
    if (combo > discount) { discount = combo; discountLabel = `Combo, ${s.comboPercent}% off`; }
  }
  const saved = lines.reduce((a, l) => a + Math.max(0, (l.variant.comparePaise ?? 0) - l.unitPaise) * l.qty, 0);
  const creditAvailable = user ? await creditBalance(user.id, tx) : 0;
  const t = totals({ lines, discount, creditAvailable, useCredit: Boolean(opts.useCredit), gstRate: s.gstin ? s.gstRate : 0 });
  return { lines, problems, saved, coupon, couponError, discountLabel, referrerId, creditAvailable, gstRate: s.gstin ? s.gstRate : 0, ...t };
}
export type Quote = Awaited<ReturnType<typeof quote>>;

// ---- Placing an order ---------------------------------------------------------------------------

export type Billing = { name: string; phone: string | null; state: string | null; gstin: string | null };

export async function placeOrder(input: {
  user: User; cart: CartLine[]; coupon?: string; useCredit: boolean; provider: Provider; billing: Billing;
  activation: Record<number, string>; expectedTotal: number; ip: string;
}) {
  return db.transaction(async (tx) => {
    // Serialises this customer's checkouts, so credit and per-customer coupon limits cannot be raced.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, input.user.id)).for("update");
    const q = await quote(input.cart, input.user, { coupon: input.coupon, useCredit: input.useCredit }, tx);
    if (!q.lines.length) throw new UserError("Your cart is empty.");
    if (q.problems.length || q.couponError || q.total !== input.expectedTotal) {
      throw new UserError("Your order changed since the page loaded. Please check the updated total and try again.");
    }
    if (q.coupon) {
      const ok = affected(await tx.execute(sql`UPDATE coupons SET used_count = used_count + 1
        WHERE id = ${q.coupon.id} AND (usage_limit IS NULL OR used_count < usage_limit)`));
      if (!ok) throw new UserError("This code has just been fully used.");
    }
    const provider: Provider = q.total === 0 ? "credit" : input.provider;
    const number = `SS-${randomCode(8)}`;
    const now = new Date();
    const [{ insertId: orderId }] = await tx.insert(orders).values({
      number, userId: input.user.id, email: input.user.email, provider,
      subtotalPaise: q.subtotal, discountPaise: q.discount, creditPaise: q.credit, totalPaise: q.total, taxPaise: q.tax, taxRate: q.gstRate,
      couponId: q.coupon?.id, couponCode: q.coupon?.code, referrerId: q.referrerId,
      billingName: input.billing.name, billingPhone: input.billing.phone, billingState: input.billing.state, billingGstin: input.billing.gstin,
      ip: input.ip, termsAcceptedAt: now, createdAt: now, expiresAt: new Date(now.getTime() + (provider === "upi" ? 24 * 60 : 30) * 60_000),
    });
    for (const l of q.lines) {
      const typed = input.activation[l.variant.id]?.trim();
      if (l.product.type === "manual" && l.product.activationPrompt && !typed) throw new UserError(`${l.product.name}: please fill in "${l.product.activationPrompt}".`);
      await tx.insert(orderItems).values({
        orderId, productId: l.product.id, variantId: l.variant.id, productName: l.product.name, variantName: l.variant.name,
        type: l.product.type, qty: l.qty, unitPaise: l.unitPaise, costPaise: l.variant.costPaise, durationDays: l.variant.durationDays, warrantyDays: l.variant.warrantyDays,
        activationInput: l.product.type === "manual" ? typed?.slice(0, 255) : null,
      });
    }
    if (q.credit) await tx.insert(creditLedger).values({ userId: input.user.id, amountPaise: -q.credit, reason: `Used on order ${number}`, orderId });
    if (q.total === 0) await settle(tx, orderId, { provider: "credit", paymentId: null });
    return { id: orderId, number, total: q.total, paid: q.total === 0 };
  });
}

// ---- Payment ------------------------------------------------------------------------------------

/**
 * Records a payment and delivers the order. Safe to call any number of times: the row lock plus the
 * paidAt check mean the checkout callback, the webhook and the reconciliation job cannot deliver twice.
 */
export async function markPaid(orderId: number, p: { provider: Provider; paymentId: string | null; amountPaise: number }) {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!o) return "not_found" as const;
    if (o.paidAt) return "already" as const;
    if (p.amountPaise !== o.totalPaise) {
      const note = `Payment ${p.paymentId} was ${rupees(p.amountPaise)}, but the order is ${rupees(o.totalPaise)}. Not delivered.`;
      await tx.update(orders).set({ status: "review", adminNote: note }).where(eq(orders.id, o.id));
      await alertAdmin(`Check payment on ${o.number}`, [note], `/admin/orders/${o.number}`, tx);
      return "mismatch" as const;
    }
    if (o.status === "cancelled") {
      // The buyer paid after the order had expired. Take back what was released, then deliver as usual.
      if (o.creditPaise) await tx.insert(creditLedger).values({ userId: o.userId, amountPaise: -o.creditPaise, reason: `Used on order ${o.number}`, orderId: o.id });
      if (o.couponId) await tx.update(coupons).set({ usedCount: sql`${coupons.usedCount} + 1` }).where(eq(coupons.id, o.couponId));
    }
    await settle(tx, o.id, p);
    return "paid" as const;
  });
}

async function settle(tx: Tx, orderId: number, p: { provider: Provider; paymentId: string | null }) {
  const s = await getSettings();
  await tx.execute(sql`INSERT INTO counters (name, value) VALUES ('invoice', LAST_INSERT_ID(1)) ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)`);
  const [[seq]] = (await tx.execute(sql`SELECT value FROM counters WHERE name = 'invoice'`)) as unknown as [{ value: number }[]];
  const now = new Date();
  // Indian financial year runs April to March, e.g. INV/26-27/00012.
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const fy = ist.getUTCMonth() >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  const invoiceNo = `${s.invoicePrefix}/${fy % 100}-${(fy + 1) % 100}/${String(seq!.value).padStart(5, "0")}`;
  await tx.update(orders).set({ status: "paid", paidAt: now, provider: p.provider, providerPaymentId: p.paymentId, invoiceNo, adminNote: null }).where(eq(orders.id, orderId));

  const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const waiting: string[] = [];
  for (const it of items) if ((await deliver(tx, o!, it)) !== "delivered") waiting.push(it.productName);

  if (o!.referrerId && o!.subtotalPaise - o!.discountPaise >= s.referralMinOrderPaise) {
    const [r] = await tx.select().from(users).where(and(eq(users.id, o!.referrerId), eq(users.status, "active")));
    if (r) {
      await tx.insert(creditLedger).values({ userId: r.id, amountPaise: s.referralRewardPaise, reason: "Referral reward", orderId });
      await queueEmail({ to: r.email, subject: `You earned ${rupees(s.referralRewardPaise)} store credit`, heading: "Your friend made their first purchase",
        lines: [`${rupees(s.referralRewardPaise)} has been added to your store credit. Use it at checkout on anything in the store.`], cta: { label: "View your credit", path: "/account/refer" } }, tx);
    }
  }
  await queueEmail({
    to: o!.email, subject: `Order ${o!.number} confirmed`, heading: waiting.length ? "Payment received" : "Your order is ready",
    lines: [
      waiting.length
        ? `${waiting.join(", ")} will follow shortly. We will email you as soon as it is ready. Anything else is available now.`
        : "Everything you bought is available in your account. For your security we never put keys or passwords in email.",
    ],
    rows: [...items.map((i) => [`${i.productName}, ${i.variantName}${i.qty > 1 ? ` x ${i.qty}` : ""}`, rupees(i.unitPaise * i.qty)] as [string, string]),
      ...(o!.discountPaise ? [["Discount", "-" + rupees(o!.discountPaise)] as [string, string]] : []),
      ...(o!.creditPaise ? [["Store credit", "-" + rupees(o!.creditPaise)] as [string, string]] : []),
      ["Paid", rupees(o!.totalPaise)]],
    cta: { label: "Open your order", path: `/account/orders/${o!.number}` },
  }, tx);
  const page = `/admin/orders/${o!.number}`, paid = rupees(o!.totalPaise);
  if (waiting.length) await alertAdmin(`${o!.number} needs delivery`, [`Paid, but not yet delivered: ${waiting.join(", ")}.`], page, tx, { push: `${waiting.join(", ")}, ${paid} paid. Please deliver it.` });
  else await queuePush(`Sold: ${items.map((i) => i.productName).join(", ")}`, `${paid} paid on ${o!.number}. It was delivered by itself.`, page, tx);
}

// ---- Delivery -----------------------------------------------------------------------------------

type Order = typeof orders.$inferSelect;
type Item = typeof orderItems.$inferSelect;

async function deliver(tx: Tx, o: Order, it: Item) {
  if (it.type === "key") {
    const [had] = await tx.select({ n: sql<number>`count(*)` }).from(licenseKeys).where(and(eq(licenseKeys.orderItemId, it.id), eq(licenseKeys.status, "sold")));
    const need = it.qty - num(had?.n);
    // One UPDATE with a LIMIT claims keys atomically: two buyers can never receive the same key.
    const got = need > 0 ? affected(await tx.execute(sql`UPDATE license_keys SET status = 'sold', order_item_id = ${it.id}, sold_at = UTC_TIMESTAMP()
      WHERE variant_id = ${it.variantId} AND status = 'available' ORDER BY id LIMIT ${sql.raw(String(need))}`)) : 0;
    if (got < need) { await tx.update(orderItems).set({ fulfilment: "awaiting_stock" }).where(eq(orderItems.id, it.id)); return "awaiting_stock"; }
  }
  if (it.type === "manual" && !it.deliveryEnc) {
    await tx.update(orderItems).set({ fulfilment: "awaiting_manual" }).where(eq(orderItems.id, it.id));
    return "awaiting_manual";
  }
  const now = new Date();
  let startsAt = now;
  if (it.durationDays && it.type !== "file") {
    // Renewing early never loses days: the new period starts when the current one ends.
    const [last] = await tx.select({ e: grants.endsAt }).from(grants)
      .where(and(eq(grants.userId, o.userId), eq(grants.productId, it.productId), eq(grants.status, "active"), isNotNull(grants.endsAt)))
      .orderBy(desc(grants.endsAt)).limit(1);
    if (last?.e && last.e > now) startsAt = last.e;
  }
  await tx.insert(grants).values({
    userId: o.userId, productId: it.productId, variantId: it.variantId, orderItemId: it.id, type: it.type, startsAt,
    endsAt: it.durationDays ? addDays(startsAt, it.durationDays) : null,
  }).onDuplicateKeyUpdate({ set: { status: "active" } });
  await tx.update(orderItems).set({ fulfilment: "delivered", deliveredAt: now }).where(eq(orderItems.id, it.id));
  return "delivered";
}

/** Admin completes a "manual" item. The note may hold credentials, so it is stored encrypted. */
export async function deliverManual(itemId: number, note: string) {
  await db.transaction(async (tx) => {
    const [r] = await tx.select({ it: orderItems, o: orders }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(eq(orderItems.id, itemId)).for("update");
    if (!r || !r.o.paidAt || r.it.fulfilment === "revoked") throw new UserError("This item cannot be delivered.");
    const first = r.it.fulfilment !== "delivered";
    const deliveryEnc = encrypt(note);
    await tx.update(orderItems).set({ deliveryEnc }).where(eq(orderItems.id, itemId));
    if (first) await deliver(tx, r.o, { ...r.it, deliveryEnc });
    await queueEmail({ to: r.o.email, subject: `${r.it.productName} is ready`, heading: first ? `${r.it.productName} is active` : `${r.it.productName}: details updated`,
      lines: ["Open your order to see the details."], cta: { label: "Open your order", path: `/account/orders/${r.o.number}` } }, tx);
  });
}

/** Delivers paid orders that were waiting for keys, oldest first. Runs after every restock. */
export async function retryAwaitingStock(variantId?: number) {
  const waiting = await db.select({ id: orderItems.id }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.fulfilment, "awaiting_stock"), variantId ? eq(orderItems.variantId, variantId) : undefined)).orderBy(asc(orders.paidAt)).limit(200);
  let done = 0;
  for (const w of waiting) {
    done += await db.transaction(async (tx) => {
      const [r] = await tx.select({ it: orderItems, o: orders }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(eq(orderItems.id, w.id)).for("update");
      if (!r || r.it.fulfilment !== "awaiting_stock" || (await deliver(tx, r.o, r.it)) !== "delivered") return 0;
      await queueEmail({ to: r.o.email, subject: `${r.it.productName} is ready`, heading: "Your key has arrived", lines: ["Thanks for waiting. Your key is now in your account."],
        cta: { label: "Open your order", path: `/account/orders/${r.o.number}` } }, tx);
      return 1;
    });
  }
  return done;
}

export async function itemKeys(itemId: number) {
  const rows = await db.select({ v: licenseKeys.valueEnc }).from(licenseKeys).where(and(eq(licenseKeys.orderItemId, itemId), eq(licenseKeys.status, "sold"))).orderBy(asc(licenseKeys.id));
  return rows.map((r) => decrypt(r.v));
}

/** Replaces a faulty key under warranty. */
export async function replaceKey(itemId: number) {
  await db.transaction(async (tx) => {
    const [r] = await tx.select({ it: orderItems, o: orders }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(eq(orderItems.id, itemId)).for("update");
    if (!r || r.it.type !== "key" || r.it.fulfilment !== "delivered") throw new UserError("Only delivered keys can be replaced.");
    await tx.update(licenseKeys).set({ status: "revoked" }).where(eq(licenseKeys.orderItemId, itemId));
    const got = affected(await tx.execute(sql`UPDATE license_keys SET status = 'sold', order_item_id = ${itemId}, sold_at = UTC_TIMESTAMP()
      WHERE variant_id = ${r.it.variantId} AND status = 'available' ORDER BY id LIMIT ${sql.raw(String(r.it.qty))}`));
    if (got < r.it.qty) throw new UserError("Not enough keys in stock for a replacement. Add keys first.");
    await queueEmail({ to: r.o.email, subject: `Replacement for ${r.it.productName}`, heading: "We have replaced your key", lines: ["The new key is in your account. The old one no longer works."],
      cta: { label: "Open your order", path: `/account/orders/${r.o.number}` } }, tx);
  });
}

// ---- Cancel and refund --------------------------------------------------------------------------

export async function cancelOrder(orderId: number, only?: OrderStatus[]) {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!o || o.paidAt || !(only ?? ["pending", "review"]).includes(o.status)) return false;
    await tx.update(orders).set({ status: "cancelled" }).where(eq(orders.id, o.id));
    if (o.creditPaise) await tx.insert(creditLedger).values({ userId: o.userId, amountPaise: o.creditPaise, reason: `Returned from order ${o.number}`, orderId: o.id });
    if (o.couponId) await tx.update(coupons).set({ usedCount: sql`greatest(${coupons.usedCount} - 1, 0)` }).where(eq(coupons.id, o.couponId));
    return true;
  });
}

/**
 * Refunds an order. `money` goes back through the payment provider, `credit` returns to store credit.
 * `send` runs while the order row is locked, so Razorpay's own refund webhook cannot book it twice.
 * With `gatewayTotal` (from that webhook) only the part not booked yet is recorded.
 */
export async function refundOrder(orderId: number, r: { money: number; credit: number; revoke: boolean; send?: (o: Order) => Promise<unknown>; gatewayTotal?: number }) {
  return db.transaction(async (tx) => {
    const [o] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!o?.paidAt) throw new UserError("Only paid orders can be refunded.");
    if (r.gatewayTotal !== undefined) {
      r.money = r.gatewayTotal - o.refundedPaise;
      if (r.money <= 0) return false;
      r.revoke = r.gatewayTotal >= o.totalPaise;
    }
    const money = o.refundedPaise + r.money, credit = o.refundedCreditPaise + r.credit;
    if (r.money < 0 || r.credit < 0 || r.money + r.credit === 0) throw new UserError("Enter an amount to refund.");
    if (money > o.totalPaise) throw new UserError(`At most ${rupees(o.totalPaise - o.refundedPaise)} can still be sent back to the customer's payment method.`);
    if (credit > o.creditPaise) throw new UserError(`At most ${rupees(o.creditPaise - o.refundedCreditPaise)} can still be returned as store credit.`);
    const full = money === o.totalPaise && credit === o.creditPaise;
    await r.send?.(o);
    await tx.update(orders).set({ refundedPaise: money, refundedCreditPaise: credit, status: full ? "refunded" : "partially_refunded" }).where(eq(orders.id, o.id));
    if (r.credit) await tx.insert(creditLedger).values({ userId: o.userId, amountPaise: r.credit, reason: `Refund for order ${o.number}`, orderId: o.id });
    if (r.revoke) {
      const its = await tx.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.orderId, o.id));
      const ids = its.map((i) => i.id);
      await tx.update(orderItems).set({ fulfilment: "revoked" }).where(inArray(orderItems.id, ids));
      await tx.update(grants).set({ status: "revoked" }).where(inArray(grants.orderItemId, ids));
      await tx.update(licenseKeys).set({ status: "revoked" }).where(inArray(licenseKeys.orderItemId, ids));
    }
    if (full && o.referrerId) {
      const [given] = await tx.select().from(creditLedger).where(and(eq(creditLedger.orderId, o.id), eq(creditLedger.userId, o.referrerId), eq(creditLedger.reason, "Referral reward"))).limit(1);
      if (given) await tx.insert(creditLedger).values({ userId: o.referrerId, amountPaise: -given.amountPaise, reason: "Referral reward reversed: order refunded", orderId: o.id });
    }
    await queueEmail({
      to: o.email, subject: `Refund for order ${o.number}`, heading: "Your refund is on its way",
      lines: [
        ...(r.money ? [`${rupees(r.money)} is being returned to your original payment method. Banks usually take 5 to 7 working days.`] : []),
        ...(r.credit ? [`${rupees(r.credit)} has been added to your store credit.`] : []),
        ...(r.revoke ? ["Access to the items in this order has ended."] : []),
      ],
      cta: { label: "Open your order", path: `/account/orders/${o.number}` },
    }, tx);
    return true;
  });
}

// ---- What a customer owns -----------------------------------------------------------------------

const live = () => and(eq(grants.status, "active"), or(isNull(grants.endsAt), gt(grants.endsAt, new Date())));

export async function activeMembership(userId: number) {
  const rows = await db.select({ endsAt: grants.endsAt }).from(grants).where(and(eq(grants.userId, userId), eq(grants.type, "membership"), live()));
  if (!rows.length) return null;
  const forever = rows.some((r) => !r.endsAt);
  return { endsAt: forever ? null : new Date(Math.max(...rows.map((r) => r.endsAt!.getTime()))) };
}

export async function canDownload(userId: number, productId: number) {
  const [own] = await db.select({ id: grants.id }).from(grants).where(and(eq(grants.userId, userId), eq(grants.productId, productId), live())).limit(1);
  if (own) return true;
  const [p] = await db.select({ m: products.inMembership, s: products.status }).from(products).where(eq(products.id, productId)).limit(1);
  return Boolean(p?.m && p.s === "active" && (await activeMembership(userId)));
}

export const expiryText = (d: Date | null) => (d ? `Active until ${day(d)}` : "Yours to keep");
