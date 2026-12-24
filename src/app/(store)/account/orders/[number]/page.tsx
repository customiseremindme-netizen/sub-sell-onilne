import type { Metadata } from "next";
import { Download, MessageSquareText } from "lucide-react";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { Refresh } from "@/components/Refresh";
import { Reveal } from "@/components/Reveal";
import { SetPassword } from "@/components/SetPassword";
import { Steps } from "@/components/Steps";
import { ItemChip, Notice, OrderChip } from "@/components/ui";
import { db, grants, orderItems, orders, productFiles, products, tickets } from "@/db";
import { Markdown } from "@/lib/markdown";
import { requireUser } from "@/lib/auth";
import { emailWorks } from "@/lib/connect";
import { addDays, bytes, day, dayTime, rupees } from "@/lib/format";
import { expiryText } from "@/lib/orders";
import { isWaiting, orderSteps, usually } from "@/lib/steps";

export const metadata: Metadata = { title: "Order" };
export default async function Order({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ new?: string }> }) {
  const { number } = await params;
  const u = await requireUser(`/account/orders/${number}`);
  const [o] = await db.select().from(orders).where(and(eq(orders.number, number), eq(orders.userId, u.id))).limit(1);
  if (!o) notFound();
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
  const own = await db.select().from(grants).where(inArray(grants.orderItemId, items.map((i) => i.id)));
  const files = await db.select().from(productFiles).where(inArray(productFiles.productId, items.map((i) => i.productId)));
  const help = new Map((await db.select({ id: products.id, howTo: products.howTo, when: products.deliveryTime }).from(products).where(inArray(products.id, items.map((i) => i.productId)))).map((p) => [p.id, p]));
  const fresh = (await searchParams).new, justPaid = Boolean(fresh && o.paidAt), unpaid = o.status === "pending" && !fresh;
  const [wrote, mail] = await Promise.all([db.select({ number: tickets.number }).from(tickets).where(and(eq(tickets.orderId, o.id), eq(tickets.userId, u.id), eq(tickets.status, "answered"))), emailWorks()]);
  const steps = unpaid ? [] : orderSteps(o, items.map((i) => ({ fulfilment: i.fulfilment, when: help.get(i.productId)?.when })));
  return (
    <>
      <div className="flex flex-wrap items-center gap-3"><h1 className="num text-[clamp(1.6rem,4vw,2.3rem)]">Order {o.number}</h1><OrderChip s={o.status} /></div>
      <p className="mt-1 text-muted">Placed {dayTime(o.createdAt)}</p>
      <div className="mt-5 grid gap-3">
        {wrote.map((t) => <Link key={t.number} href={`/account/support/${t.number}`} className="flex items-center gap-3 rounded-xl bg-gold px-4 py-3 text-gold-ink"><MessageSquareText size={22} className="shrink-0" /><span>We wrote to you about this order. <strong className="underline">Read it and reply</strong></span></Link>)}
        {justPaid && <Notice tone="good">{steps.length ? "Thank you, your payment is confirmed." : "Thank you. Everything below is ready to use."}</Notice>}
        {steps.length > 0 && <section aria-label="Progress" className="card p-5"><Steps steps={steps} /><p className="mt-4 border-t border-line pt-3.5 text-muted">This page updates by itself.{mail && " We also email you when something changes."}</p><Refresh every={o.status === "pending" ? 10 : 30} /></section>}
        {unpaid && <Notice tone="warn">This order is not paid yet. <Link className="font-semibold underline" href={`/pay/${o.number}`}>Finish paying</Link></Notice>}
        {o.status === "cancelled" && <Notice>This order was cancelled and nothing was delivered. If you did pay, <Link className="font-semibold underline" href={`/support?topic=payment&order=${o.number}`}>tell us</Link> and we will find the payment.</Notice>}
      </div>
      {!u.hasPassword && <div className="mt-4"><SetPassword email={u.email} /></div>}
      <ul className="mt-5 grid gap-4">
        {items.map((it) => {
          const g = own.find((x) => x.orderItemId === it.id);
          const mine = files.filter((f) => f.productId === it.productId);
          const covered = it.deliveredAt && it.warrantyDays ? addDays(it.deliveredAt, it.warrantyDays) : null;
          return (
            <li key={it.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1"><div><h2 className="text-xl">{it.productName}</h2><p className="text-muted">{it.variantName}{it.qty > 1 && `, ${it.qty} of these`}</p></div>{o.paidAt && <ItemChip s={it.fulfilment} />}</div>
              {it.activationInput && <p className="mt-2 text-muted">You asked us to use: <strong className="text-ink">{it.activationInput}</strong></p>}
              {o.paidAt && items.length > 1 && isWaiting(it.fulfilment) && help.get(it.productId)?.when && <p className="mt-2 text-muted">{usually(help.get(it.productId)!.when!).replace(/^u/, "U")}</p>}
              {it.fulfilment === "delivered" && (
                <div className="mt-4 grid gap-3">
                  {it.type === "key" && <Reveal id={it.id} label={it.qty > 1 ? "Show my keys" : "Show my key"} />}
                  {it.type === "manual" && <Reveal id={it.id} label="Show details" />}
                  {it.type === "file" && mine.map((f) => <a key={f.id} href={`/api/download/${f.id}`} className="btn btn-brand btn-sm justify-self-start"><Download size={17} />{f.name} <span className="font-normal opacity-80">{bytes(f.size)}</span></a>)}
                  {it.type === "membership" && <Link href="/account/library" className="btn btn-brand btn-sm justify-self-start">Open your library</Link>}
                  {help.get(it.productId)?.howTo && it.type !== "file" && <details className="rounded-xl bg-tint px-4 py-2.5"><summary className="font-semibold">How to activate it</summary><div className="pt-2"><Markdown text={help.get(it.productId)!.howTo!} /></div></details>}
                  <p className="text-muted">{g && expiryText(g.endsAt)}{covered && covered > new Date() && `. Covered by warranty until ${day(covered)}`}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <dl className="card grid gap-1.5 p-5">
          {([["Subtotal", o.subtotalPaise], ["Discount", -o.discountPaise], ["Store credit", -o.creditPaise]] as const).filter(([k, v]) => v || k === "Subtotal").map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="num">{rupees(v)}</dd></div>)}
          <div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd className="num">{rupees(o.totalPaise)}</dd></div>
          {o.refundedPaise + o.refundedCreditPaise > 0 && <div className="flex justify-between"><dt className="text-muted">Refunded</dt><dd className="num">{rupees(o.refundedPaise + o.refundedCreditPaise)}</dd></div>}
        </dl>
        <div className="grid content-start gap-2.5">{o.paidAt && <Link href={`/account/orders/${o.number}/invoice`} className="btn btn-line">View invoice</Link>}<Link href={`/support?topic=delivery&order=${o.number}`} className="btn btn-line">Report a problem</Link></div>
      </div>
    </>
  );
}
