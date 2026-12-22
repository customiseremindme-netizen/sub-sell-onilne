import { CircleAlert, CircleCheck } from "lucide-react";
import Link from "@/components/Link";
import { and, desc, eq, gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { runJobsNow } from "@/actions/admin";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { SalesChart } from "@/components/SalesChart";
import { Notice, OrderChip } from "@/components/ui";
import { db, grants, jobRuns, orderItems, orders, products, users, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { DEMO_PAYMENTS, IS_HTTPS, razorpayReady, RAZORPAY, SMTP } from "@/lib/env";
import { DAY, dayTime, rupees } from "@/lib/format";
import { stockFor } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

const IST = 5.5 * 3600_000;

export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireStaff();
  const s = await getSettings();
  // Days run midnight to midnight in India, not in UTC.
  const today = Math.floor((Date.now() + IST) / DAY) * DAY - IST;
  const from = new Date(today - 29 * DAY), prev = new Date(today - 59 * DAY);
  const net = sql`${orders.totalPaise} - ${orders.refundedPaise}`;
  const [byDay, [before], [subs], [fresh], recent, keyPlans, waiting, [job], best, [costs]] = await Promise.all([
    db.select({ d: sql<string>`date_format(${orders.paidAt} + interval 330 minute, '%Y-%m-%d')`.as("d"), paise: sql<number>`sum(${net})`, n: sql<number>`count(*)` }).from(orders).where(gte(orders.paidAt, from)).groupBy(sql`d`),
    db.select({ paise: sql<number>`coalesce(sum(${net}), 0)` }).from(orders).where(and(gte(orders.paidAt, prev), sql`${orders.paidAt} < ${from}`)),
    db.select({ n: sql<number>`count(*)` }).from(grants).where(and(eq(grants.status, "active"), isNotNull(grants.endsAt), gt(grants.endsAt, new Date()))),
    db.select({ n: sql<number>`count(*)` }).from(users).where(and(eq(users.role, "customer"), gte(users.createdAt, from))),
    db.select().from(orders).where(isNotNull(orders.paidAt)).orderBy(desc(orders.paidAt)).limit(6),
    db.select({ id: variants.id, v: variants.name, p: products.name }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(and(eq(products.type, "key"), eq(products.status, "active"), eq(variants.active, true))),
    db.selectDistinct({ number: orders.number, name: orders.billingName, status: orders.status, at: orders.createdAt }).from(orders).leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(sql`${orders.status} = 'review' OR (${orders.paidAt} IS NOT NULL AND ${orderItems.fulfilment} IN ('awaiting_manual', 'awaiting_stock'))`).orderBy(orders.createdAt).limit(8),
    db.select().from(jobRuns).orderBy(desc(jobRuns.id)).limit(1),
    db.select({ name: orderItems.productName, n: sql<number>`sum(${orderItems.qty})`.as("n"), paise: sql<number>`sum(${orderItems.qty} * ${orderItems.unitPaise})`.as("paise") }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(and(gte(orders.paidAt, from), inArray(orders.status, ["paid", "partially_refunded"]))).groupBy(orderItems.productName).orderBy(desc(sql`paise`)).limit(5),
    db.select({ cost: sql<number>`coalesce(sum(${orderItems.qty} * ${orderItems.costPaise}), 0)`, known: sql<number>`count(${orderItems.costPaise})`, n: sql<number>`count(*)`, tax: sql<number>`(select coalesce(sum(tax_paise), 0) from orders where paid_at >= ${from})` }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(gte(orders.paidAt, from)),
  ]);
  const days = Array.from({ length: 30 }, (_, i) => {
    const t = new Date(today - (29 - i) * DAY + IST);
    const key = t.toISOString().slice(0, 10), r = byDay.find((x) => x.d === key);
    return { day: key, label: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(t), paise: Number(r?.paise ?? 0), orders: Number(r?.n ?? 0) };
  });
  const sales = days.reduce((a, d) => a + d.paise, 0), n = days.reduce((a, d) => a + d.orders, 0), was = Number(before!.paise);
  const stock = await stockFor(keyPlans.map((k) => k.id));
  const low = keyPlans.filter((k) => stock.get(k.id)! <= s.lowStockThreshold);
  const setup = me.role !== "admin" ? [] : ([
    [Boolean(s.legalName && s.address && s.supportEmail && s.grievanceOfficer), "Business name, address, support email and Grievance Officer. Indian e-commerce rules require these to be shown.", "/admin/settings"],
    [razorpayReady() || (s.upiEnabled && Boolean(s.upiId)), "Connect Razorpay in the server settings, or turn on UPI QR payments.", "/admin/settings#payments"],
    [!razorpayReady() || Boolean(RAZORPAY.webhookSecret), "Add the Razorpay webhook, so orders complete even if the customer closes the page.", "/admin/settings#payments"],
    [Boolean(SMTP.host), "Connect email (SMTP). Until then, no receipts, reminders or password resets are sent.", "/admin/activity"],
    [IS_HTTPS, "Run the site on https before you take real payments.", ""], [!DEMO_PAYMENTS, "Test payments are on. They switch off by themselves on a live address.", ""],
    [s.requireAdmin2fa, "Require 2-step sign-in for everyone in this admin area.", "/admin/settings#security"],
  ] as [boolean, string, string][]).filter(([ok]) => !ok);
  return (
    <>
      <Head title="Overview" />
      {(await searchParams).denied && <div className="mb-5"><Notice tone="warn">Only administrators can open that page.</Notice></div>}
      {setup.length > 0 && <section className="card mb-6 p-5"><h2 className="mb-3 text-xl">Before you open the shop</h2><ul className="grid gap-2">{setup.map(([, t, h]) => <li key={t} className="flex gap-2.5"><CircleAlert size={20} className="mt-0.5 shrink-0 text-warn" /><span>{t} {h && <Link className="link" href={h}>Open</Link>}</span></li>)}</ul></section>}
      <dl className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {([["Sales, last 30 days", rupees(sales), was ? `${sales >= was ? "Up" : "Down"} ${Math.abs(Math.round(((sales - was) / was) * 100))}% on the 30 days before` : "No sales in the 30 days before"], ["Paid orders", String(n), n ? `${rupees(Math.round(sales / n))} on average` : "None yet"], ["Active plans", String(subs!.n), "Running now, with an end date"], me.role === "admin" ? ["Profit, last 30 days", Number(costs!.known) ? rupees(sales - Number(costs!.tax) - Number(costs!.cost)) : "–", !Number(costs!.known) ? "Add supplier costs to your plans to see this" : Number(costs!.known) < Number(costs!.n) ? "Some sold plans have no cost set" : "After supplier cost and GST, before payment fees"] : ["New customers", String(fresh!.n), "In the last 30 days"]] as const).map(([k, v, d]) => <div key={k} className="card p-4 sm:p-5"><dt className="text-muted">{k}</dt><dd className="num mt-1 text-[1.7rem] font-bold leading-tight sm:text-[2rem]">{v}</dd><dd className="mt-0.5 text-[.98rem] text-muted">{d}</dd></div>)}
      </dl>
      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr]">
        <section className="card p-5"><h2 className="text-xl">Sales per day</h2><p className="mb-3 text-muted">Paid orders after refunds, last 30 days</p><SalesChart data={days} /></section>
        <section className="card p-5"><h2 className="mb-3 text-xl">Needs you now</h2>
          {!waiting.length && !low.length ? <p className="flex items-center gap-2 text-good"><CircleCheck size={20} />All orders are delivered and stock is fine.</p> : (
            <ul className="grid gap-2.5">{waiting.map((w) => <li key={w.number}><Link href={`/admin/orders/${w.number}`} className="flex items-center justify-between gap-3 hover:underline"><span><strong className="num">{w.number}</strong><span className="block text-muted">{w.name}</span></span><span className="chip bg-warn-bg text-warn">{w.status === "review" ? "Check payment" : "Deliver"}</span></Link></li>)}
              {low.map((k) => <li key={"s" + k.id}><Link href={`/admin/stock?plan=${k.id}`} className="flex items-center justify-between gap-3 hover:underline"><span><strong>{k.p}</strong><span className="block text-muted">{k.v}</span></span><span className={`chip ${stock.get(k.id) ? "bg-warn-bg text-warn" : "bg-bad-bg text-bad"}`}>{stock.get(k.id) ? `${stock.get(k.id)} left` : "Out of stock"}</span></Link></li>)}</ul>)}
        </section>
        <section className="card p-5"><h2 className="mb-3 text-xl">Latest paid orders</h2>{recent.length ? <ul className="divide-y divide-line">{recent.map((o) => <li key={o.id}><Link href={`/admin/orders/${o.number}`} className="flex items-center justify-between gap-4 py-2.5 hover:underline"><span className="min-w-0"><strong>{o.billingName}</strong><span className="num block text-muted">{o.number}<span className="max-sm:hidden">, {dayTime(o.paidAt)}</span></span></span><span className="flex shrink-0 items-center gap-x-4 gap-y-1 max-sm:flex-col max-sm:items-end"><strong className="num text-right sm:order-2 sm:w-20">{rupees(o.totalPaise)}</strong><OrderChip s={o.status} /></span></Link></li>)}</ul> : <p className="text-muted">Orders appear here as soon as they are paid.</p>}</section>
        <div className="grid content-start gap-6">
          <section className="card p-5"><h2 className="mb-3 text-xl">Best sellers, 30 days</h2>{best.length ? <ol className="grid gap-2">{best.map((b) => <li key={b.name} className="flex justify-between gap-3"><span>{b.name}<span className="text-muted">, {Number(b.n)} sold</span></span><strong className="num">{rupees(Number(b.paise))}</strong></li>)}</ol> : <p className="text-muted">No sales yet.</p>}</section>
          {me.role === "admin" && <section className="card p-5"><h2 className="text-xl">Automation</h2><p className="mb-3 mt-1 text-muted">{job ? <>Last run {dayTime(job.startedAt)}. {job.summary}.</> : "Has not run yet. It starts by itself every 5 minutes, or through /api/cron."}</p><ActionForm action={runJobsNow}><Submit className="btn btn-line btn-sm" busy="Running…">Run now</Submit></ActionForm></section>}
        </div>
      </div>
    </>
  );
}
