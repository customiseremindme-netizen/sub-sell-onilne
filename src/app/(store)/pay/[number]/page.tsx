import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { cancelMyOrder, simulatePayment, submitUtr } from "@/actions/shop";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { RazorpayButton } from "@/components/CheckoutBits";
import { Copy } from "@/components/Copy";
import { db, orders } from "@/db";
import { requireUser } from "@/lib/auth";
import { DEMO_PAYMENTS, RAZORPAY } from "@/lib/env";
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
          {o.provider === "razorpay" && o.providerOrderId && <RazorpayButton keyId={RAZORPAY.keyId} orderId={o.providerOrderId} number={o.number} amount={o.totalPaise} store={s.storeName} label={`Pay ${rupees(o.totalPaise)}`} buyer={{ name: o.billingName, email: o.email, contact: o.billingPhone ?? "" }} nonce={(await headers()).get("x-nonce") ?? undefined} />}
          {o.provider === "demo" && DEMO_PAYMENTS && <ActionForm action={simulatePayment}><input type="hidden" name="number" value={o.number} /><Submit className="btn btn-gold !min-h-13 w-full text-lg">Simulate a successful payment</Submit></ActionForm>}
          {o.provider === "upi" && (
            <>
              <ol className="grid gap-1 text-muted"><li>1. Scan with any UPI app, or tap the button on your phone.</li><li>2. Pay the exact amount shown.</li><li>3. Enter the 12-digit reference (UTR) from your app below.</li></ol>
              <img src={qr} alt={`UPI QR code to pay ${rupees(o.totalPaise)} to ${s.upiId}`} className="mx-auto w-60 rounded-xl bg-white p-2" />
              <p className="flex items-center justify-center gap-2 text-center">UPI ID <strong>{s.upiId}</strong><Copy text={s.upiId} /></p>
              <a href={upi} className="btn btn-line md:hidden">Open my UPI app</a>
              <ActionForm action={submitUtr} className="grid gap-3"><input type="hidden" name="number" value={o.number} /><Field name="utr" label="UPI reference (UTR)" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="12 digits" /><Submit className="btn btn-gold !min-h-12">I have paid</Submit></ActionForm>
            </>
          )}
          <ActionForm action={cancelMyOrder} confirm="Cancel this order? Do this only if you have not paid."><input type="hidden" name="number" value={o.number} /><Submit className="btn w-full text-muted hover:bg-tint">Cancel this order</Submit></ActionForm>
        </div>
      </div>
      <p className="mt-5 text-center text-muted">We never see or store your card, bank or UPI PIN details.</p>
    </div>
  );
}
