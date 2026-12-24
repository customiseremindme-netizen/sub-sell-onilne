import { and, eq, gt, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { db, emails, grants, jobRuns, orderItems, orders, pool, products, rateLimits, sessions, tokens, users, variants } from "@/db";
import { razorpay } from "./connect";
import { addDays, DAY, day } from "./format";
import { alertAdmin, flushEmails, queueEmail } from "./mail";
import { cancelOrder, markPaid, retryAwaitingStock, stockFor } from "./orders";
import { fetchRzpOrderPayments } from "./razorpay";
import { rateLimit } from "./ratelimit";
import { getSettings } from "./settings";

/** Finds payments whose browser callback and webhook both went missing, then closes stale orders. */
async function reconcileOrders() {
  let recovered = 0, expired = 0;
  const { ready } = await razorpay();
  const open = await db.select().from(orders).where(and(eq(orders.status, "pending"), lt(orders.createdAt, new Date(Date.now() - 3 * 60_000)))).limit(100);
  for (const o of open) {
    if (o.provider === "razorpay" && o.providerOrderId && ready) {
      try {
        const paid = (await fetchRzpOrderPayments(o.providerOrderId)).find((p) => p.status === "captured");
        if (paid) { await markPaid(o.id, { provider: "razorpay", paymentId: paid.id, amountPaise: paid.amount }); recovered++; continue; }
      } catch (e) {
        console.error("reconcile", o.number, e);
        // Razorpay unreachable: do not close it blind. After two days the order belongs to old keys and never will answer.
        if (Date.now() - o.expiresAt.getTime() < 2 * DAY) continue;
      }
    }
    if (o.expiresAt < new Date() && (await cancelOrder(o.id, ["pending"]))) expired++;
  }
  return { recovered, expired };
}

async function renewals() {
  const now = new Date();
  let reminded = 0, ended = 0;
  // `reminded` counts the notices sent, so each one goes out once: 1 = a week before, 2 = the day before.
  for (const [stage, days] of [[2, 1], [1, 7]] as const) {
    const due = await db.select({ g: grants, u: users, p: products }).from(grants)
      .innerJoin(users, eq(users.id, grants.userId)).innerJoin(products, eq(products.id, grants.productId))
      .where(and(eq(grants.status, "active"), eq(users.status, "active"), lt(grants.reminded, stage), isNotNull(grants.endsAt),
        gt(grants.endsAt, now), lte(grants.endsAt, addDays(now, days)),
        sql`DATEDIFF(${grants.endsAt}, ${grants.startsAt}) > ${days}`)).limit(200);
    for (const { g, u, p } of due) {
      await db.update(grants).set({ reminded: stage }).where(eq(grants.id, g.id));
      const [renewed] = await db.select({ id: grants.id }).from(grants).where(and(eq(grants.userId, u.id), eq(grants.productId, p.id), eq(grants.status, "active"), gt(grants.endsAt, g.endsAt!))).limit(1);
      if (renewed) continue;
      await queueEmail({ to: u.email, subject: `${p.name} ends on ${day(g.endsAt)}`, heading: `${p.name} ends ${stage === 2 ? "tomorrow" : "in a week"}`,
        lines: ["We never charge you automatically. If you want to continue, renew now: your new period starts when this one ends, so you lose no days."], cta: { label: "Renew", path: `/product/${p.slug}` } });
      reminded++;
    }
  }
  const over = await db.select({ g: grants, u: users, p: products }).from(grants).innerJoin(users, eq(users.id, grants.userId)).innerJoin(products, eq(products.id, grants.productId))
    .where(and(eq(grants.status, "active"), isNotNull(grants.endsAt), lte(grants.endsAt, now))).limit(500);
  for (const { g, u, p } of over) {
    await db.update(grants).set({ status: "expired" }).where(eq(grants.id, g.id));
    ended++;
    const [renewed] = await db.select({ id: grants.id }).from(grants).where(and(eq(grants.userId, u.id), eq(grants.productId, p.id), eq(grants.status, "active"))).limit(1);
    if (!renewed && u.status === "active") {
      await queueEmail({ to: u.email, subject: `${p.name} has ended`, heading: `${p.name} has ended`, lines: ["You have not been charged. You can start again at any time."], cta: { label: "Start again", path: `/product/${p.slug}` } });
    }
  }
  return { reminded, ended };
}

/** Product pages promise activation within a day, and the delivery policy offers a refund after two. Warn before each. */
async function lateOrders() {
  const HOUR = 3600_000, now = Date.now();
  const rows = await db.select({ id: orders.id, number: orders.number, paidAt: orders.paidAt, name: orderItems.productName }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orderItems.fulfilment, "awaiting_manual"), lte(orders.paidAt, new Date(now - 20 * HOUR)))).orderBy(orders.paidAt).limit(100);
  let warned = 0;
  for (const [id, r] of new Map(rows.map((x) => [x.id, x]))) {
    const last = now - r.paidAt!.getTime() >= 44 * HOUR;
    if (!(await rateLimit(`late:${last ? 44 : 20}:${id}`, 1, 30 * 86_400))) continue;
    await alertAdmin(last ? `${r.number} has waited almost 2 days` : `${r.number} is still waiting`, [last ? `${r.name} was paid 44 hours ago. After 48 hours the customer can ask for a full refund.` : `${r.name} was paid 20 hours ago. Please deliver it today.`], `/admin/orders/${r.number}`);
    warned++;
  }
  return warned;
}

async function lowStock() {
  const s = await getSettings();
  const rows = await db.select({ v: variants, p: products }).from(variants).innerJoin(products, eq(products.id, variants.productId))
    .where(and(eq(products.type, "key"), eq(products.status, "active"), eq(variants.active, true)));
  const stock = await stockFor(rows.map((r) => r.v.id));
  const low = rows.filter((r) => stock.get(r.v.id)! <= s.lowStockThreshold);
  if (!low.length || !(await rateLimit("low-stock-alert", 1, 86_400))) return 0;
  await alertAdmin("Stock is running low", low.map((r) => `${r.p.name}, ${r.v.name}: ${stock.get(r.v.id)} left`), "/admin/stock");
  return low.length;
}

async function cleanUp() {
  const now = new Date();
  await db.delete(sessions).where(lt(sessions.expiresAt, now));
  await db.delete(tokens).where(lt(tokens.expiresAt, now));
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, now));
  await db.delete(jobRuns).where(lt(jobRuns.startedAt, addDays(now, -14)));
  await db.delete(emails).where(and(inArray(emails.status, ["sent", "not_configured"]), lt(emails.createdAt, addDays(now, -90))));
}

export async function runJobs() {
  const conn = await pool.getConnection();
  try {
    // One run at a time across all app processes.
    const [[lock]] = (await conn.query("SELECT GET_LOCK('subsell_jobs', 0) AS ok")) as unknown as [{ ok: number }[]];
    if (!lock?.ok) return { ok: true, summary: "Skipped: another run is in progress" };
    const t0 = Date.now();
    const parts: string[] = [];
    let ok = true;
    const step = async (name: string, fn: () => Promise<string>) => {
      try { const r = await fn(); if (r) parts.push(r); } catch (e) { ok = false; parts.push(`${name} failed: ${(e as Error).message}`); console.error("job", name, e); }
    };
    await step("Orders", async () => { const r = await reconcileOrders(); return [r.recovered && `${r.recovered} payments recovered`, r.expired && `${r.expired} unpaid orders closed`].filter(Boolean).join(", "); });
    await step("Deliveries", async () => { const n = await retryAwaitingStock(); return n ? `${n} waiting deliveries completed` : ""; });
    await step("Renewals", async () => { const r = await renewals(); return [r.reminded && `${r.reminded} renewal reminders`, r.ended && `${r.ended} subscriptions ended`].filter(Boolean).join(", "); });
    await step("Late orders", async () => { const n = await lateOrders(); return n ? `${n} late orders reported` : ""; });
    await step("Stock", async () => { const n = await lowStock(); return n ? `low stock alert for ${n} plans` : ""; });
    await step("Email", async () => { const r = await flushEmails(50); return [r.sent && `${r.sent} emails sent`, r.failed && `${r.failed} emails failed`].filter(Boolean).join(", "); });
    await step("Clean-up", async () => { await cleanUp(); return ""; });
    const summary = (parts.join("; ") || "Nothing to do").slice(0, 500);
    await db.insert(jobRuns).values({ ms: Date.now() - t0, ok, summary, startedAt: new Date(t0) });
    return { ok, summary };
  } finally {
    await conn.query("SELECT RELEASE_LOCK('subsell_jobs')").catch(() => {});
    conn.release();
  }
}
