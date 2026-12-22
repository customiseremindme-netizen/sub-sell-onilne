import type { Metadata } from "next";
import type { ReactNode } from "react";
import { updateSettings } from "@/actions/admin";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { Notice } from "@/components/ui";
import { requireStaff } from "@/lib/auth";
import { APP_URL, RAZORPAY, razorpayReady } from "@/lib/env";
import { INDIAN_STATES } from "@/lib/format";
import { getSettings, type SettingKey } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };
const Section = ({ id, title, intro, keys, children }: { id: string; title: string; intro?: ReactNode; keys: SettingKey[]; children: ReactNode }) => (
  <section id={id} className="card scroll-mt-6 p-5"><h2 className="text-xl">{title}</h2>{intro && <p className="mt-1 text-muted">{intro}</p>}
    <ActionForm action={updateSettings} className="mt-4 grid gap-4"><input type="hidden" name="$keys" value={keys.join(",")} />{children}<Submit className="btn btn-gold justify-self-start">Save</Submit></ActionForm></section>
);
export default async function SettingsPage() {
  await requireStaff("admin");
  const s = await getSettings();
  const two = "grid gap-4 sm:grid-cols-2";
  return (
    <div className="max-w-4xl"><Head title="Settings" />
      <div className="grid gap-6">
        <Section id="store" title="Store" keys={["storeName", "tagline", "announcement"]}><div className={two}><Field name="storeName" label="Store name" defaultValue={s.storeName} maxLength={60} /><Field name="tagline" label="Tagline" defaultValue={s.tagline} maxLength={160} /></div><Field name="announcement" label="Notice at the top of every page" defaultValue={s.announcement} maxLength={200} hint="Leave empty to hide it." /></Section>
        <Section id="business" title="Business and contact details" intro="These appear in the footer, on invoices and in the legal pages. Indian e-commerce rules require your legal name, address, customer care contact and Grievance Officer to be shown." keys={["legalName", "address", "jurisdiction", "supportEmail", "supportPhone", "whatsapp", "supportHours", "grievanceOfficer", "adminAlertEmail"]}>
          <div className={two}><Field name="legalName" label="Legal business name" defaultValue={s.legalName} /><Field name="grievanceOfficer" label="Grievance Officer" defaultValue={s.grievanceOfficer} hint="Name and designation" /></div><Field name="address" label="Registered address" as="textarea" rows={2} defaultValue={s.address} />
          <div className={two}><Field name="supportEmail" label="Support email" type="email" defaultValue={s.supportEmail} /><Field name="supportPhone" label="Support phone" type="tel" defaultValue={s.supportPhone} /><Field name="whatsapp" label="WhatsApp number" type="tel" defaultValue={s.whatsapp} hint="With country code. Adds a chat link." /><Field name="supportHours" label="Support hours" defaultValue={s.supportHours} /><Field name="jurisdiction" label="City whose courts apply" defaultValue={s.jurisdiction} hint="Used in the terms" /><Field name="adminAlertEmail" label="Send alerts to" type="email" defaultValue={s.adminAlertEmail} hint="New orders to deliver, low stock, support messages" /></div></Section>
        <Section id="payments" title="Payments" keys={["razorpayEnabled", "upiEnabled", "upiId", "upiName"]}>
          <Notice tone={razorpayReady() ? "good" : "warn"}>{razorpayReady() ? "Razorpay keys are set on the server." : "Razorpay is not connected. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET on your server, then restart it."}</Notice>
          <Check name="razorpayEnabled" defaultChecked={s.razorpayEnabled}>Offer Razorpay at checkout: UPI, cards, net banking and wallets</Check>
          <p className="text-muted">In Razorpay, add this webhook address: <code className="break-all rounded bg-tint px-1.5 py-0.5 text-ink">{APP_URL}/api/webhooks/razorpay</code> with the events payment.captured, order.paid, payment.failed, refund.processed and refund.failed.{razorpayReady() && !RAZORPAY.webhookSecret && " The webhook secret is still missing."}</p>
          <Check name="upiEnabled" defaultChecked={s.upiEnabled}>Offer UPI QR. You check each payment and approve it by hand</Check>
          <div className={two}><Field name="upiId" label="UPI ID" defaultValue={s.upiId} placeholder="name@bank" /><Field name="upiName" label="Name on the UPI account" defaultValue={s.upiName} /></div></Section>
        <Section id="tax" title="Tax and invoices" intro="Prices include GST. Fill this in only if you are registered; until then invoices show no tax." keys={["gstin", "gstRate", "sellerState", "invoicePrefix"]}><div className={two}><Field name="gstin" label="GSTIN" defaultValue={s.gstin} maxLength={15} className="uppercase" /><Field name="gstRate" label="GST rate (%)" type="number" min={0} max={40} defaultValue={s.gstRate} hint="Ask your accountant which rate applies" /><Field name="sellerState" label="Your state" as="select" defaultValue={s.sellerState}><option value="">Choose</option>{INDIAN_STATES.map((x) => <option key={x}>{x}</option>)}</Field><Field name="invoicePrefix" label="Invoice number starts with" defaultValue={s.invoicePrefix} maxLength={10} /></div></Section>
        <Section id="referrals" title="Refer and earn" keys={["referralEnabled", "referralDiscountPercent", "referralRewardPaise", "referralMinOrderPaise"]}><Check name="referralEnabled" defaultChecked={s.referralEnabled}>Let customers invite friends</Check><div className="grid gap-4 sm:grid-cols-3"><Field name="referralDiscountPercent" label="Friend's discount (%)" type="number" min={0} max={90} defaultValue={s.referralDiscountPercent} hint="First order only" /><Field name="referralRewardPaise" label="Reward (₹)" inputMode="decimal" defaultValue={s.referralRewardPaise / 100} hint="Paid as store credit" /><Field name="referralMinOrderPaise" label="Smallest order (₹)" inputMode="decimal" defaultValue={s.referralMinOrderPaise / 100} /></div></Section>
        <Section id="rules" title="Stock and refunds" intro="The refund days are also filled into your refund policy." keys={["lowStockThreshold", "refundWindowDays", "refundProcessDays"]}><div className="grid gap-4 sm:grid-cols-3"><Field name="lowStockThreshold" label="Low stock alert at" type="number" min={0} defaultValue={s.lowStockThreshold} hint="Keys left per plan" /><Field name="refundWindowDays" label="Days to ask for a refund" type="number" min={1} defaultValue={s.refundWindowDays} /><Field name="refundProcessDays" label="Working days to pay it" type="number" min={1} defaultValue={s.refundProcessDays} /></div></Section>
        <Section id="security" title="Security" keys={["requireAdmin2fa"]}><Check name="requireAdmin2fa" defaultChecked={s.requireAdmin2fa}>Require 2-step sign-in for everyone who can open this admin area</Check></Section>
      </div>
    </div>
  );
}
