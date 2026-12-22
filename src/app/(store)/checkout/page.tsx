import type { Metadata } from "next";
import { Lock, TriangleAlert } from "lucide-react";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { applyCoupon, checkout } from "@/actions/shop";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { CreditToggle, NumberField } from "@/components/CheckoutBits";
import { Notice } from "@/components/ui";
import { db, orders } from "@/db";
import { getUser } from "@/lib/auth";
import { guestReferrer, readCart, readCoupon } from "@/lib/cart";
import { DEMO_PAYMENTS, razorpayReady } from "@/lib/env";
import { askLabel, INDIAN_STATES, rupees, wantsNumber } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { quote } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function Checkout({ searchParams }: { searchParams: Promise<{ credit?: string }> }) {
  const [user, cart] = await Promise.all([getUser(), readCart()]);
  if (!cart.length) redirect("/cart");
  const s = await getSettings();
  const useCredit = Boolean(user) && (await searchParams).credit === "1", referrerId = user ? null : await guestReferrer();
  const coupon = await readCoupon();
  const q = await quote(cart, user, { coupon, useCredit, referrerId });
  if (!q.lines.length) redirect("/cart");
  // A code that stopped being valid must not block the order, so price without it and say why.
  const view = q.couponError ? await quote(cart, user, { useCredit, referrerId }) : q;
  const [last] = user && s.gstin ? await db.select({ state: orders.billingState, gstin: orders.billingGstin }).from(orders).where(eq(orders.userId, user.id)).orderBy(desc(orders.id)).limit(1) : [];
  const asks = view.lines.filter((l) => l.product.type === "manual" && l.product.activationPrompt), warnings = view.lines.filter((l) => l.product.important);
  const methods = [
    ...(s.razorpayEnabled && razorpayReady() ? [["razorpay", "UPI, cards, net banking, wallets", "Paid securely through Razorpay. Delivery is automatic."]] : []),
    ...(s.upiEnabled && s.upiId ? [["upi", "Scan a UPI QR code", "Pay from any UPI app and enter the reference. We confirm it by hand, so delivery takes longer."]] : []),
    ...(DEMO_PAYMENTS ? [["demo", "Test payment", "Only visible on a test site. No money moves."]] : []),
  ] as [string, string, string][];
  const row = "flex justify-between gap-4";
  return (
    <div className="wrap pt-8 lg:pt-12">
      <h1 className="mb-6 text-[clamp(1.9rem,4.4vw,2.7rem)]">Checkout</h1>
      {q.problems.length > 0 && <div className="mb-4"><Notice tone="warn">{q.problems.join(" ")} <Link href="/cart" className="font-semibold underline">Update your cart</Link></Notice></div>}
      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:items-start">
        <section aria-label="Order summary" className="card p-5 lg:sticky lg:top-20 lg:order-2">
          <h2 className="mb-3 text-xl">Your order</h2>
          <ul className="grid gap-2.5">{view.lines.map((l) => <li key={l.variant.id} className={row}><span>{l.product.name}<span className="block text-muted">{l.variant.name}{l.qty > 1 && `, ${l.qty} of these`}</span></span><span className="num font-semibold">{rupees(l.unitPaise * l.qty)}</span></li>)}</ul>
          <div className="my-4 border-t border-line" />
          <ActionForm action={applyCoupon} hideMessage={false}>
            {view.coupon ? <div className="flex items-center justify-between gap-3"><span>Code <strong>{view.coupon.code}</strong> applied</span><Submit name="remove" value="1" className="link" busy="…">Remove</Submit></div>
              : <div className="flex gap-2"><input name="code" aria-label="Discount code" placeholder="Discount code" autoComplete="off" maxLength={32} className="field uppercase placeholder:normal-case" /><Submit className="btn btn-line" busy="…">Apply</Submit></div>}
          </ActionForm>
          {q.couponError && coupon && <p className="mt-2 text-warn">Code {coupon}: {q.couponError}</p>}
          {view.creditAvailable > 0 && <div className="mt-4"><CreditToggle on={useCredit} label={`Use my store credit (${rupees(view.creditAvailable)})`} /></div>}
          <dl className="mt-4 grid gap-1.5 border-t border-line pt-4">
            <div className={row}><dt>Subtotal</dt><dd className="num">{rupees(view.subtotal)}</dd></div>
            {view.discount > 0 && <div className={`${row} text-good`}><dt>{view.discountLabel}</dt><dd className="num">−{rupees(view.discount)}</dd></div>}
            {view.credit > 0 && <div className={`${row} text-good`}><dt>Store credit</dt><dd className="num">−{rupees(view.credit)}</dd></div>}
            <div className={`${row} mt-1 items-baseline text-xl font-bold`}><dt>Total</dt><dd className="num text-2xl">{rupees(view.total)}</dd></div>
            {view.saved + view.discount > 0 && <p className="mt-1 rounded-xl bg-good-bg px-4 py-2.5 font-semibold text-good">You save {rupees(view.saved + view.discount)}</p>}
            {view.tax > 0 && <p className="text-muted">Includes {rupees(view.tax)} GST at {view.gstRate}%</p>}
          </dl>
        </section>

        <ActionForm action={checkout} className="grid gap-6 lg:order-1">
          <input type="hidden" name="expectedTotal" value={view.total} />
          {useCredit && <input type="hidden" name="useCredit" value="on" />}
          <section className="card grid gap-4 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2 className="text-xl">Your details</h2>{!user && <p className="text-muted">Bought here before? <Link href="/login?next=/checkout" className="link">Sign in</Link></p>}</div>
            {user && <p className="text-muted">Order updates go to <strong className="text-ink">{user.email}</strong></p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field name="name" label="Full name" defaultValue={user?.name} autoComplete="name" required />
              <Field name="phone" label={user ? "Mobile number (optional)" : "Mobile number"} type="tel" inputMode="tel" defaultValue={user?.phone ?? ""} autoComplete="tel" required={!user} />
              {!user && <Field name="email" label="Email" type="email" autoComplete="email" required wrap="sm:col-span-2" hint="We send your order here. We never send your codes by email." />}
              {s.gstin && <><Field name="state" label="State" as="select" defaultValue={last?.state ?? ""} autoComplete="address-level1"><option value="" disabled>Choose your state</option>{INDIAN_STATES.map((x) => <option key={x}>{x}</option>)}</Field>
              <Field name="gstin" label="GSTIN (only for businesses)" defaultValue={last?.gstin ?? ""} maxLength={15} autoComplete="off" /></>}
            </div>
          </section>
          {asks.length > 0 && <section className="card grid gap-4 p-5"><div><h2 className="text-xl">Where should we add your plans?</h2><p className="mt-1 text-muted">Check each one twice: a plan cannot be moved once it is active. Never type a password here.</p></div>
            {asks.map((l) => wantsNumber(l.product)
              ? <NumberField key={l.variant.id} name={`activation-${l.variant.id}`} label={askLabel(l.product)} defaultValue={user?.phone ?? ""} />
              : <Field key={l.variant.id} name={`activation-${l.variant.id}`} label={askLabel(l.product)} maxLength={250} required />)}
          </section>}
          {warnings.length > 0 && <section className="grid gap-2 rounded-[1.125rem] bg-warn-bg p-5"><h2 className="flex items-center gap-2 text-xl text-warn"><TriangleAlert size={21} />Read before you pay</h2>{warnings.map((l) => <details key={l.variant.id} open={warnings.length === 1}><summary className="font-semibold underline underline-offset-4">{l.product.name}</summary><div className="pt-2"><Markdown text={l.product.important!} /></div></details>)}</section>}
          {view.total > 0 ? (
            <fieldset className="card p-5"><legend className="sr-only">Payment method</legend><h2 className="mb-3 text-xl">How would you like to pay?</h2>
              {methods.length === 0 ? <Notice tone="warn">Payments are not set up yet, so orders cannot be placed. Please check back soon.</Notice> : <div className="grid gap-2">{methods.map(([v, t, d], i) => <label key={v} className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-line px-4 py-3 has-[:checked]:border-brand has-[:checked]:bg-tint"><input type="radio" name="provider" value={v} defaultChecked={i === 0} className="mt-1.5 size-4.5 accent-[var(--brand)]" /><span><strong>{t}</strong><span className="block text-muted">{d}</span></span></label>)}</div>}
            </fieldset>
          ) : <input type="hidden" name="provider" value="credit" />}
          <Check name="terms">I agree to the <Link href="/legal/terms" target="_blank" className="link">terms</Link> and <Link href="/legal/refunds" target="_blank" className="link">refund policy</Link>, and I want digital items delivered straight away.</Check>
          <Submit disabled={view.total > 0 && !methods.length} className="btn btn-gold !min-h-13 text-lg" busy="Placing your order…"><Lock size={18} />{view.total ? `Continue to pay ${rupees(view.total)}` : "Place order"}</Submit>
        </ActionForm>
      </div>
    </div>
  );
}
