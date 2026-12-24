import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { cancelMyOrder, simulatePayment, submitUtr } from "@/actions/shop";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { RazorpayButton } from "@/components/CheckoutBits";
import { Copy } from "@/components/Copy";
import { Refresh } from "@/components/Refresh";
import { db, orders } from "@/db";
import { requireUser } from "@/lib/auth";
import { razorpay } from "@/lib/connect";
import { DEMO_PAYMENTS } from "@/lib/env";
import { dayTime, rupees } from "@/lib/format";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Pay for your order", robots: { index: false } };

export default async function Pay({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const user = await requireUser(`/pay/${number}`);
  const [o] = await db.select().from(orders).where(and(eq(orders.number, number), eq(orders.userId, user.id))).limit(1);
  if (!o) notFound();
  if (o.status !== "pending") redirect(`/account/orders/${o.number}`);
  const s = await getSettings();
  const upi = o.provider === "upi" ? `upi://pay?${new URLSearchParams({ pa: s.upiId, pn: s.upiName || s.storeName, am: (o.totalPaise / 100).toFixed(2), cu: "INR", tn: o.number }).toString().replace(/\+/g, "%20")}` : "";
  const qr = upi ? await QRCode.toDataURL(upi, { margin: 1, width: 480, errorCorrectionLevel: "M" }) : "";
  return (
    <div className="wrap max-w-lg pt-10">
      <div className="card overflow-hidden shadow-card">
        <div className="p-6"><h1 className="text-2xl">Pay for order {o.number}</h1><p className="num mt-3 text-[2.6rem] font-bold leading-none">{rupees(o.totalPaise)}</p><p className="mt-3 text-muted">We are holding this order until {dayTime(o.expiresAt)}.</p></div>
        <div className="border-t border-line" />
        <div className="grid gap-4 p-6">
          {o.provider === "razorpay" && o.providerOrderId && <RazorpayButton keyId={(await razorpay()).keyId} orderId={o.providerOrderId} number={o.number} amount={o.totalPaise} store={s.storeName} label={`Pay ${rupees(o.totalPaise)}`} buyer={{ name: o.billingName, email: o.email, contact: o.billingPhone ?? "" }} nonce={(await headers()).get("x-nonce") ?? undefined} />}
          {o.provider === "demo" && DEMO_PAYMENTS && <ActionForm action={simulatePayment}><input type="hidden" name="number" value={o.number} /><Submit className="btn btn-gold !min-h-13 w-full text-lg">Simulate a successful payment</Submit></ActionForm>}
          {o.provider === "upi" && (
            <>
              <section className="grid gap-3"><h2 className="text-xl">1. Pay {rupees(o.totalPaise)}</h2>
                <a href={upi} className="btn btn-gold !min-h-13 text-lg md:hidden">Open my UPI app</a>
                <img src={qr} alt={`UPI QR code to pay ${rupees(o.totalPaise)} to ${s.upiId}`} className="mx-auto hidden w-60 rounded-xl bg-white p-2 md:block" />
                <p className="hidden text-center text-muted md:block">Scan it with any UPI app.</p>
                <details className="fold rounded-xl bg-tint px-4 py-2.5 md:hidden"><summary className="font-semibold">Pay from another phone</summary><img src={qr} alt={`UPI QR code to pay ${rupees(o.totalPaise)} to ${s.upiId}`} className="mx-auto my-3 w-56 rounded-xl bg-white p-2" /></details>
                <dl className="grid gap-2">{([["UPI ID", s.upiId, s.upiId], ["Amount", rupees(o.totalPaise), (o.totalPaise / 100).toFixed(2)]] as const).map(([k, v, raw]) => <div key={k} className="flex items-center justify-between gap-3"><dt className="text-muted">{k}</dt><dd className="flex min-w-0 items-center gap-2.5"><strong className="num min-w-0 break-all">{v}</strong><Copy text={raw} label="Copy" /></dd></div>)}</dl></section>
              <ActionForm action={submitUtr} className="grid gap-3 border-t border-line pt-4"><input type="hidden" name="number" value={o.number} /><h2 className="text-xl">2. Tell us the reference</h2><Field name="utr" label="12-digit UPI reference" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="12 digits" hint="Open the payment in your app. Google Pay calls it UPI transaction ID, PhonePe calls it UTR and Paytm calls it UPI Ref No." /><Submit className="btn btn-gold !min-h-12">I have paid</Submit></ActionForm>
            </>
          )}
          <ActionForm action={cancelMyOrder} confirm="Cancel this order? Do this only if you have not paid."><input type="hidden" name="number" value={o.number} /><Submit className="btn w-full text-muted hover:bg-tint">Cancel this order</Submit></ActionForm>
        </div>
      </div>
      <Refresh every={20} />
      <p className="mt-5 text-center text-muted">We never see or store your card, bank or UPI PIN details.</p>
    </div>
  );
}
