import { Circle, CircleAlert, CircleCheck } from "lucide-react";
import Link from "@/components/Link";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { runJobsNow } from "@/actions/admin";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { PhoneAlerts } from "@/components/Connect";
import { Refresh } from "@/components/Refresh";
import { SalesChart } from "@/components/SalesChart";
import { Notice, OrderChip } from "@/components/ui";
import { db, grants, jobRuns, orderItems, orders, products, tickets, users, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { razorpay, smtp } from "@/lib/connect";
import { APP_URL, DEMO_PAYMENTS, IS_HTTPS } from "@/lib/env";
import { DAY, dayTime, hoursSince, rupees, waited } from "@/lib/format";
import { stockFor } from "@/lib/orders";
import { devices, pushKeys } from "@/lib/push";
import { getSettings } from "@/lib/settings";

const IST = 5.5 * 3600_000;

type Step = { ok: boolean; title: string; why: string; href?: string; cta?: string };
/** Everything the owner has to do once. It disappears when all of it is done. */
const Guide = ({ steps, left }: { steps: Step[]; left: number }) => (
  <section className="card mb-6 p-5"><div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 className="text-xl">Get your shop ready</h2><p className="num text-muted">{steps.length - left} of {steps.length} done</p></div>
    <div className="mb-4 mt-2 h-2 overflow-hidden rounded-full bg-tint" aria-hidden><div className="h-full rounded-full bg-good" style={{ width: `${((steps.length - left) / steps.length) * 100}%` }} /></div>
    <ul className="grid gap-3.5">{steps.filter((x) => !x.ok).map((x) => <li key={x.title} className="flex gap-3"><Circle size={20} className="mt-0.5 shrink-0 text-muted" aria-hidden /><div className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-5"><p><strong className="block">{x.title}</strong><span className="text-muted">{x.why}</span></p>{x.href && <Link href={x.href} className="btn btn-line btn-sm shrink-0 max-sm:mt-2">{x.cta}</Link>}</div></li>)}</ul>
    {left < steps.length && <p className="mt-4 flex gap-2.5 border-t border-line pt-4 text-muted"><CircleCheck size={20} className="mt-0.5 shrink-0 text-good" aria-hidden /><span>Done: {steps.filter((x) => x.ok).map((x) => x.title.toLowerCase()).join(", ")}.</span></p>}
  </section>
);

export default async function Overview({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireStaff();
  const [s, rzp, mail, phones, { pub }] = await Promise.all([getSettings(), razorpay(), smtp(), devices(), pushKeys()]);
  // Days run midnight to midnight in India, not in UTC.
  const today = Math.floor((Date.now() + IST) / DAY) * DAY - IST;
  const from = new Date(today - 29 * DAY), prev = new Date(today - 59 * DAY);
  const net = sql`${orders.totalPaise} - ${orders.refundedPaise}`;
  const [byDay, [before], [subs], [fresh], recent, keyPlans, waiting, [job], best, [costs], [shown], asks] = await Promise.all([
    db.select({ d: sql<string>`date_format(${orders.paidAt} + interval 330 minute, '%Y-%m-%d')`.as("d"), paise: sql<number>`sum(${net})`, n: sql<number>`count(*)` }).from(orders).where(gte(orders.paidAt, from)).groupBy(sql`d`),
    db.select({ paise: sql<number>`coalesce(sum(${net}), 0)` }).from(orders).where(and(gte(orders.paidAt, prev), sql`${orders.paidAt} < ${from}`)),
    db.select({ n: sql<number>`count(*)` }).from(grants).where(and(eq(grants.status, "active"), isNotNull(grants.endsAt), gt(grants.endsAt, new Date()))),
    db.select({ n: sql<number>`count(*)` }).from(users).where(and(eq(users.role, "customer"), gte(users.createdAt, from))),
    db.select().from(orders).where(isNotNull(orders.paidAt)).orderBy(desc(orders.paidAt)).limit(6),
    db.select({ id: variants.id, v: variants.name, p: products.name }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(and(eq(products.type, "key"), eq(products.status, "active"), eq(variants.active, true))),
    db.select({ number: orders.number, name: orders.billingName, status: orders.status, made: orders.createdAt, paid: orders.paidAt, what: sql<string>`group_concat(distinct ${orderItems.productName} separator ', ')` }).from(orders).leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(sql`${orders.status} = 'review' OR (${orders.paidAt} IS NOT NULL AND ${orderItems.fulfilment} IN ('awaiting_manual', 'awaiting_stock'))`).groupBy(orders.number, orders.billingName, orders.status, orders.createdAt, orders.paidAt)
      .orderBy(sql`${orders.status} = 'review' desc`, orders.createdAt).limit(9), // a payment to check takes a moment and holds up everything after it
    db.select().from(jobRuns).orderBy(desc(jobRuns.id)).limit(1),
    db.select({ name: orderItems.productName, n: sql<number>`sum(${orderItems.qty})`.as("n"), paise: sql<number>`sum(${orderItems.qty} * ${orderItems.unitPaise})`.as("paise") }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(and(gte(orders.paidAt, from), inArray(orders.status, ["paid", "partially_refunded"]))).groupBy(orderItems.productName).orderBy(desc(sql`paise`)).limit(5),
    db.select({ cost: sql<number>`coalesce(sum(${orderItems.qty} * ${orderItems.costPaise}), 0)`, known: sql<number>`count(${orderItems.costPaise})`, n: sql<number>`count(*)`, tax: sql<number>`(select coalesce(sum(tax_paise), 0) from orders where paid_at >= ${from})` }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId)).where(gte(orders.paidAt, from)),
    db.select({ n: sql<number>`count(*)` }).from(products).where(eq(products.status, "active")),
    db.select({ number: tickets.number, subject: tickets.subject, name: tickets.name, at: tickets.updatedAt }).from(tickets).where(eq(tickets.status, "open")).orderBy(asc(tickets.updatedAt)).limit(5),
  ]);
  const days = Array.from({ length: 30 }, (_, i) => {
    const t = new Date(today - (29 - i) * DAY + IST);
    const key = t.toISOString().slice(0, 10), r = byDay.find((x) => x.d === key);
    return { day: key, label: new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(t), paise: Number(r?.paise ?? 0), orders: Number(r?.n ?? 0) };
  });
  const sales = days.reduce((a, d) => a + d.paise, 0), n = days.reduce((a, d) => a + d.orders, 0), was = Number(before!.paise);
  const stock = await stockFor(keyPlans.map((k) => k.id));
  const low = keyPlans.filter((k) => stock.get(k.id)! <= s.lowStockThreshold);
  const admin = me.role === "admin", mine = phones.filter((d) => d.userId === me.id).map((d) => d.id);
  const upi = s.upiEnabled && Boolean(s.upiId), test = /\.hostingersite\.com$/;
  const steps: Step[] = !admin ? [] : [
    { ok: Boolean(me.totpEnabledAt), title: "Protect your sign-in", why: "A code from your phone, so a stolen password is not enough.", href: "/account/security", cta: "Set it up" },
    { ok: !test.test(me.email), title: "Sign in with your real email", why: "Your sign-in name is not a mailbox yet, so a lost password could not be reset.", href: "/account/profile#email", cta: "Change it" },
    { ok: upi || (s.razorpayEnabled && rzp.ready && !rzp.test), title: "Take payments", why: "Turn on UPI with your UPI ID, or connect Razorpay. Until then nobody can buy.", href: "/admin/settings#payments", cta: "Set up payments" },
    { ok: Boolean(s.legalName && s.address && s.supportEmail && s.grievanceOfficer), title: "Add your business details", why: "Legal name, address, support email and Grievance Officer. Indian rules require shops to show them.", href: "/admin/settings#business", cta: "Add details" },
    { ok: mail.ready, title: "Connect your email", why: "Without it, customers get no order emails and cannot reset a password.", href: "/admin/settings#email", cta: "Connect email" },
    { ok: mine.length > 0, title: "Get order alerts on your phone", why: "Open this page on your phone and turn on alerts below.", href: "#alerts", cta: "Go to alerts" },
    { ok: Number(shown!.n) > 0, title: "Show products in the shop", why: "All your products are hidden.", href: "/admin/products", cta: "Choose products" },
    { ok: !test.test(new URL(APP_URL).hostname), title: "Use your own web address", why: "The shop is on a free test address, and Google is asked not to list it." },
  ];
  const left = steps.filter((x) => !x.ok).length;
  const warnings = !admin ? [] : ([
    [!rzp.ready || Boolean(rzp.webhookSecret), "Add the Razorpay webhook, so orders complete even if the customer closes the page.", "/admin/settings#payments"],
    [!(upi && rzp.ready && rzp.test), "Razorpay uses test keys, so customers do not see it at checkout.", "/admin/settings#payments"],
    [IS_HTTPS, "Run the site on https before you take real payments.", ""], [!DEMO_PAYMENTS, "Test payments are on. They switch off by themselves on a live address.", ""],
    [s.requireAdmin2fa, "Require 2-step sign-in for everyone in this admin area.", "/admin/settings#security"],
  ] as [boolean, string, string][]).filter(([ok]) => !ok);
  const busy = waiting.length + asks.length + low.length > 0;
  const todo = (key: string, href: string, title: string, about: React.ReactNode, tag: string, tone = "bg-warn-bg text-warn") => <li key={key}><Link href={href} className="group flex items-center justify-between gap-3"><span className="min-w-0"><strong className="block wrap-anywhere group-hover:underline">{title}</strong><span className="block text-muted">{about}</span></span><span className={`chip shrink-0 ${tone}`}>{tag}</span></Link></li>;
  return (
    <>
      <Head title="Overview" /><Refresh every={60} minutes={240} />
      {(await searchParams).denied && <div className="mb-5"><Notice tone="warn">Only administrators can open that page.</Notice></div>}
      {busy && <section className="card mb-6 p-5"><h2 className="mb-3 text-xl">Needs you now</h2><ul className="grid gap-x-12 gap-y-3.5 xl:grid-cols-2">
        {waiting.slice(0, 8).map((w) => { const h = hoursSince(w.paid ?? w.made); return todo(w.number, `/admin/orders/${w.number}`, w.what, <>{w.name}, <span className={h >= 44 ? "font-semibold text-bad" : h >= 20 ? "font-semibold text-warn" : ""}>waiting {waited(w.paid ?? w.made)}</span></>, w.status === "review" ? "Check payment" : "Deliver", h >= 44 ? "bg-bad-bg text-bad" : undefined); })}
        {asks.map((t) => todo(t.number, `/admin/tickets/${t.number}`, t.subject, `${t.name}, waiting ${waited(t.at)}`, "Reply"))}
        {low.map((k) => todo("s" + k.id, `/admin/stock?plan=${k.id}`, k.p, k.v, stock.get(k.id) ? `${stock.get(k.id)} left` : "Out of stock", stock.get(k.id) ? undefined : "bg-bad-bg text-bad"))}
      </ul>{waiting.length > 8 && <p className="mt-4"><Link className="link" href="/admin/orders?show=todo">See every order that needs action</Link></p>}</section>}
      {left > 0 && <Guide steps={steps} left={left} />}
      {warnings.length > 0 && <ul className="mb-6 grid gap-2">{warnings.map(([, t, h]) => <li key={t} className="flex gap-2.5"><CircleAlert size={20} className="mt-0.5 shrink-0 text-warn" /><span>{t} {h && <Link className="link" href={h}>Open</Link>}</span></li>)}</ul>}
      <dl className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {([["Sales, last 30 days", rupees(sales), was ? `${sales >= was ? "Up" : "Down"} ${Math.abs(Math.round(((sales - was) / was) * 100))}% on the 30 days before` : "No sales in the 30 days before"], ["Paid orders", String(n), n ? `${rupees(Math.round(sales / n))} on average` : "None yet"], ["Active plans", String(subs!.n), "Running now, with an end date"], me.role === "admin" ? ["Profit, last 30 days", Number(costs!.known) ? rupees(sales - Number(costs!.tax) - Number(costs!.cost)) : "–", !Number(costs!.n) ? "Nothing sold yet" : !Number(costs!.known) ? "Add supplier costs to your plans to see this" : Number(costs!.known) < Number(costs!.n) ? "Some sold plans have no cost set" : "After supplier cost and GST, before payment fees"] : ["New customers", String(fresh!.n), "In the last 30 days"]] as const).map(([k, v, d]) => <div key={k} className="card p-4 sm:p-5"><dt className="text-muted">{k}</dt><dd className="num mt-1 text-[1.7rem] font-bold leading-tight sm:text-[2rem]">{v}</dd><dd className="mt-0.5 text-[.98rem] text-muted">{d}</dd></div>)}
      </dl>
      <div className="grid gap-6 xl:grid-cols-[1.7fr_1fr] xl:items-start">
        <div className="grid gap-6 *:min-w-0">
        <section className="card p-5"><h2 className="text-xl">Sales per day</h2><p className="mb-3 text-muted">Paid orders after refunds, last 30 days</p><SalesChart data={days} /></section>
        <section className="card p-5"><h2 className="mb-3 text-xl">Latest paid orders</h2>{recent.length ? <ul className="divide-y divide-line">{recent.map((o) => <li key={o.id}><Link href={`/admin/orders/${o.number}`} className="flex items-center justify-between gap-4 py-2.5 hover:underline"><span className="min-w-0"><strong>{o.billingName}</strong><span className="num block text-muted">{o.number}<span className="max-sm:hidden">, {dayTime(o.paidAt)}</span></span></span><span className="flex shrink-0 items-center gap-x-4 gap-y-1 max-sm:flex-col max-sm:items-end"><strong className="num text-right sm:order-2 sm:w-20">{rupees(o.totalPaise)}</strong><OrderChip s={o.status} /></span></Link></li>)}</ul> : <p className="text-muted">Orders appear here as soon as they are paid.</p>}</section>
        </div>
        <div className="grid gap-6 *:min-w-0">
          {!busy && <section className="card p-5"><h2 className="mb-3 text-xl">Needs you now</h2><p className="flex items-center gap-2 text-good"><CircleCheck size={20} className="shrink-0" />Nothing. All orders are delivered, all messages are answered and stock is fine.</p></section>}
          <section id="alerts" className="card scroll-mt-6 p-5"><h2 className="mb-3 text-xl">Alerts on this device</h2><PhoneAlerts publicKey={pub} known={mine} /></section>
          <section className="card p-5"><h2 className="mb-3 text-xl">Best sellers, 30 days</h2>{best.length ? <ol className="grid gap-2">{best.map((b) => <li key={b.name} className="flex justify-between gap-3"><span>{b.name}<span className="text-muted">, {Number(b.n)} sold</span></span><strong className="num">{rupees(Number(b.paise))}</strong></li>)}</ol> : <p className="text-muted">No sales yet.</p>}</section>
          {admin && <section className="card p-5"><h2 className="text-xl">Automation</h2><p className="mb-3 mt-1 text-muted">{job ? <>Last run {dayTime(job.startedAt)}. {job.summary}.</> : "Has not run yet. It starts by itself every 5 minutes, or through /api/cron."}</p><ActionForm action={runJobsNow}><Submit className="btn btn-line btn-sm" busy="Running…">Run now</Submit></ActionForm></section>}
        </div>
      </div>
    </>
  );
}
