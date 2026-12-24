import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { Phone } from "lucide-react";
import { approvePayment, deliverItem, messageBuyer, refund, rejectOrder, replaceItemKey } from "@/actions/admin";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { Copy } from "@/components/Copy";
import { Fill } from "@/components/Fill";
import { ItemChip, Notice, OrderChip } from "@/components/ui";
import { db, orderItems, orders, products, tickets, users } from "@/db";
import { requireStaff } from "@/lib/auth";
import { emailWorks } from "@/lib/connect";
import { decrypt } from "@/lib/crypto";
import { askForCode, dialable, readyNote, takesLonger } from "@/lib/delivery";
import { APP_URL } from "@/lib/env";
import { addDays, day, dayTime, hoursSince, rupees, termNote, waited, wantsNumber } from "@/lib/format";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Order" };
/** What an action just did. `told` says whether the customer hears about it by email. */
const did = (what: string | undefined, told: boolean): [text: string, warn?: boolean] | null => {
  const also = told ? "The customer has an email about it." : "Email is not connected, so tell the customer yourself.";
  switch (what) {
    case "approved": return [`Payment approved. Everything that could be delivered has been. ${also}`];
    case "cancelled": return [`Order cancelled. ${also}`];
    case "refunded": return [`Refund recorded. ${also}`];
    case "refunded-upi": return [`Refund recorded. Now send the money from your UPI app: that cannot be done from here. ${also}`, true];
    default: return null;
  }
};
export default async function OrderAdmin({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireStaff();
  const [o] = await db.select().from(orders).where(eq(orders.number, (await params).number)).limit(1);
  if (!o) notFound();
  const news = did((await searchParams).done, await emailWorks());
  const [s, items, [u], threads] = await Promise.all([getSettings(), db.select().from(orderItems).where(eq(orderItems.orderId, o.id)), db.select().from(users).where(eq(users.id, o.userId)).limit(1), db.select().from(tickets).where(eq(tickets.orderId, o.id))]);
  const sold = new Map((await db.select({ id: products.id, name: products.name, type: products.type, access: products.access, prompt: products.activationPrompt, note: products.supplierNote }).from(products).where(inArray(products.id, items.map((i) => i.productId)))).map((p) => [p.id, p]));
  const phone = dialable(o.billingPhone), hello = `Hi ${o.billingName.split(" ")[0]}, this is ${s.storeName}.`, link = `${APP_URL}/account/orders/${o.number}`;
  const wa = (text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  const names = items.map((i) => i.productName).join(", "), open = items.find((i) => i.fulfilment === "awaiting_manual"), about = open && (sold.get(open.productId) ?? { name: open.productName, type: open.type });
  const late = o.paidAt ? hoursSince(o.paidAt) : 0;
  const leftMoney = o.totalPaise - o.refundedPaise, leftCredit = o.creditPaise - o.refundedCreditPaise;
  const cost = items.reduce((a, i) => a + (i.costPaise ?? 0) * i.qty, 0), noCost = items.some((i) => i.costPaise === null);
  const info: [string, React.ReactNode][] = [
    ["Placed", dayTime(o.createdAt)], ["Paid", o.paidAt ? dayTime(o.paidAt) : "Not yet"], ["Payment", { razorpay: "Razorpay", upi: "UPI by hand", demo: "Test payment", credit: "Store credit" }[o.provider]],
    ["Payment reference", o.providerPaymentId || o.utr || "–"], ["Invoice", o.invoiceNo || "–"], ["Customer", u && me.role === "admin" ? <Link key="c" className="link" href={`/admin/customers/${u.id}`}>{u.name}</Link> : o.billingName], ["Email", o.email], ...(phone ? [] : [["Phone", o.billingPhone || "–"] as [string, string]]), ["State", o.billingState || "–"], ["GSTIN", o.billingGstin || "–"], ["IP address", o.ip || "–"],
  ];
  return (
    <>
      <Head title={<span className="flex flex-wrap items-center gap-3"><span className="num">{o.number}</span><OrderChip s={o.status} /></span>}><Link href="/admin/orders" className="btn btn-line">All orders</Link></Head>
      {news && <div className="mb-5"><Notice tone={news[1] ? "warn" : "good"}>{news[0]}</Notice></div>}
      {o.adminNote && <div className="mb-5"><Notice tone="warn">{o.adminNote}</Notice></div>}
      <div className="grid gap-6 *:min-w-0 xl:grid-cols-[1.6fr_1fr] xl:items-start">
        <div className="grid gap-6 *:min-w-0">
          {!o.paidAt && (
            <section className="card p-5"><h2 className="text-xl">{o.status === "review" ? "Check this payment" : "Payment received another way?"}</h2>
              <p className="mb-4 mt-1 text-muted">{o.utr ? <>The customer says they paid {rupees(o.totalPaise)} with reference <strong className="num text-ink">{o.utr}</strong>. Find it in your bank or UPI app first, and match both the reference and the amount.</> : <>Approve only after {rupees(o.totalPaise)} shows in your bank account.</>}</p>
              <ActionForm action={approvePayment} confirm={`Approve ${rupees(o.totalPaise)} and deliver this order?`} className="flex flex-wrap items-end gap-3"><input type="hidden" name="number" value={o.number} /><Field name="reference" label="Reference you matched" defaultValue={o.utr ?? ""} maxLength={60} wrap="w-60" /><Submit className="btn btn-gold">Approve and deliver</Submit></ActionForm>
              {o.status !== "cancelled" && <ActionForm action={rejectOrder} confirm="Cancel this order and tell the customer?" className="mt-3"><input type="hidden" name="number" value={o.number} /><Submit className="btn btn-bad">No payment found, cancel</Submit></ActionForm>}
            </section>
          )}
          {items.map((it) => (
            <section key={it.id} className="card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-xl">{it.productName}</h2><p className="text-muted">{it.variantName}, {it.qty} × {rupees(it.unitPaise)}{termNote(it.variantName, it.durationDays, ". ")}{it.warrantyDays > 0 && it.deliveredAt && `. Warranty until ${day(addDays(it.deliveredAt, it.warrantyDays))}`}</p></div>{o.paidAt && <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><ItemChip s={it.fulfilment} />{it.fulfilment === "awaiting_manual" && <span className={late >= 44 ? "font-semibold text-bad" : late >= 20 ? "font-semibold text-warn" : "text-muted"}>waiting {waited(o.paidAt)}</span>}</span>}</div>
              {it.activationInput && <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tint px-4 py-2.5"><p>Customer entered: <strong className="num break-all text-lg">{it.activationInput}</strong></p><Copy text={it.activationInput} label="Copy" /></div>}
              {sold.get(it.productId)?.note && <div className="mt-3 rounded-lg border border-line px-4 py-2.5"><strong>Where to buy it</strong>{me.role === "admin" && it.costPaise !== null && <span className="text-muted">, costs you {rupees(it.costPaise * it.qty)}</span>}<p className="whitespace-pre-line break-words text-muted">{sold.get(it.productId)!.note!.split(/(https:\/\/\S+)/).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noopener noreferrer" className="link">{x}</a> : x))}</p></div>}
              {it.fulfilment === "awaiting_stock" && <p className="mt-3 text-warn">No keys left. <Link className="link" href={`/admin/stock?plan=${it.variantId}`}>Add keys</Link> and this is delivered by itself.</p>}
              {it.type === "manual" && o.paidAt && it.fulfilment !== "revoked" && <ActionForm action={deliverItem} className="mt-4 grid gap-3"><input type="hidden" name="itemId" value={it.id} /><Field name="note" label={it.fulfilment === "delivered" ? "Details the customer sees" : "What does the customer need to know?"} as="textarea" rows={4} defaultValue={it.deliveryEnc ? decrypt(it.deliveryEnc) : readyNote(sold.get(it.productId) ?? { name: it.productName, type: it.type }, it.activationInput)} hint={it.fulfilment === "delivered" ? "Stored encrypted. Shown only to this customer after they sign in." : "Ready to send. Change it if you need to. Only this customer sees it, after they sign in."} /><Submit className="btn btn-gold justify-self-start">{it.fulfilment === "delivered" ? "Save and tell the customer" : "Mark as delivered"}</Submit></ActionForm>}
              {it.type === "key" && it.fulfilment === "delivered" && <ActionForm action={replaceItemKey} confirm="Send a new key from stock? The old one is marked as used up." className="mt-4"><input type="hidden" name="itemId" value={it.id} /><Submit className="btn btn-line">Send a replacement key</Submit></ActionForm>}
            </section>
          ))}
        </div>
        <aside className="grid gap-6 *:min-w-0">
          <section className="card p-5"><h2 className="text-lg">{o.billingName}</h2>
            {phone && <><p className="mt-1 flex flex-wrap items-center gap-2"><span className="num text-lg">{o.billingPhone}</span><Copy text={o.billingPhone!} /><a href={`tel:+${phone}`} className="btn btn-line btn-sm"><Phone size={16} />Call</a></p>
              <p className="mt-4 font-semibold">Write on WhatsApp</p><p className="mt-1 flex flex-wrap gap-2">{([["Ask them to reply", `${hello} We need something from you to finish your order ${o.number} (${names}). Please open it and reply there: ${link}`], ...(o.paidAt && !open ? [["Say it is ready", `${hello} Your order ${o.number} (${names}) is ready. Open it here: ${link}`]] : []), ["Something else", `${hello} This is about your order ${o.number}. `]] as [string, string][]).map(([t, text]) => <a key={t} href={wa(text)} target="_blank" rel="noopener noreferrer" className="btn btn-line btn-sm">{t}</a>)}</p></>}
          </section>
          <details className="card p-5" open={Boolean(open)}><summary className="fold text-lg font-bold">Message on this order</summary><ActionForm action={messageBuyer} resetOnOk className="mt-3 grid gap-3"><input type="hidden" name="number" value={o.number} />
            {about && <p className="flex flex-wrap gap-2 text-[.98rem]">{wantsNumber({ access: "access" in about ? about.access : null, activationPrompt: "prompt" in about ? about.prompt : null }) && <Fill name="body" text={askForCode(about, open!.activationInput)}>Ask for the one-time code</Fill>}<Fill name="body" text={takesLonger(about)}>It takes longer</Fill></p>}<Field name="body" label="Message" as="textarea" rows={3} maxLength={5000} hint="They read and answer it on their order. If email is connected, they also get an email." /><Submit className="btn btn-brand justify-self-start" busy="Sending…">Send</Submit></ActionForm></details>
          <dl className="card grid gap-1.5 p-5">{([["Subtotal", o.subtotalPaise], [o.couponCode ? `Code ${o.couponCode}` : "Discount", -o.discountPaise], ["Store credit", -o.creditPaise]] as const).filter(([k, v]) => v || k === "Subtotal").map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-muted">{k}</dt><dd className="num">{rupees(v)}</dd></div>)}<div className="flex justify-between text-lg font-bold"><dt>Total</dt><dd className="num">{rupees(o.totalPaise)}</dd></div>{o.taxPaise > 0 && <div className="flex justify-between"><dt className="text-muted">GST included, {o.taxRate}%</dt><dd className="num">{rupees(o.taxPaise)}</dd></div>}{o.refundedPaise + o.refundedCreditPaise > 0 && <div className="flex justify-between"><dt className="text-muted">Refunded</dt><dd className="num">{rupees(o.refundedPaise + o.refundedCreditPaise)}</dd></div>}{me.role === "admin" && cost > 0 && <div className="mt-2 border-t border-line pt-2"><div className="flex justify-between"><dt className="text-muted">Supplier cost{noCost && ", some not set"}</dt><dd className="num">{rupees(cost)}</dd></div><div className="flex justify-between font-bold"><dt>Profit before payment fees</dt><dd className="num">{rupees(o.totalPaise - o.taxPaise - o.refundedPaise - cost)}</dd></div></div>}</dl>
          <dl className="card grid gap-2 p-5">{info.map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="min-w-0 wrap-anywhere text-right">{v}</dd></div>)}</dl>
          {threads.length > 0 && <section className="card p-5"><h2 className="mb-2 text-lg">Support</h2><ul className="grid gap-1">{threads.map((t) => <li key={t.id}><Link className="link" href={`/admin/tickets/${t.number}`}>{t.subject}</Link> <span className="text-muted">{t.status}</span></li>)}</ul></section>}
          {me.role === "admin" && o.paidAt && leftMoney + leftCredit > 0 && (
            <details className="card p-5"><summary className="fold text-lg font-bold">Refund</summary>
              <ActionForm action={refund} confirm="Refund this order? This cannot be undone." className="mt-4 grid gap-4"><input type="hidden" name="number" value={o.number} />
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">{leftMoney > 0 && <Field name="money" label="Back to payment method (₹)" inputMode="decimal" defaultValue={leftMoney / 100} hint={`Up to ${rupees(leftMoney)}`} />}{leftCredit > 0 && <Field name="credit" label="Back as store credit (₹)" inputMode="decimal" defaultValue={leftCredit / 100} hint={`Up to ${rupees(leftCredit)}`} />}</div>
                <Check name="revoke" defaultChecked>End the customer&apos;s access to everything in this order</Check>
                <p className="text-muted">{o.provider === "razorpay" ? "The money is sent back through Razorpay straight away." : o.provider === "upi" ? "This records the refund. You must send the money yourself from your UPI app." : "This records the refund."}</p>
                <Submit className="btn btn-bad justify-self-start">Refund</Submit></ActionForm></details>
          )}
        </aside>
      </div>
    </>
  );
}
