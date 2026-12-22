import type { Metadata } from "next";
import { and, eq, isNotNull } from "drizzle-orm";
import type { ReactNode } from "react";
import { updateSettings } from "@/actions/admin";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { Notice } from "@/components/ui";
import { db, products, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { APP_URL, RAZORPAY, razorpayReady } from "@/lib/env";
import { INDIAN_STATES, rupees } from "@/lib/format";
import { afterOffer } from "@/lib/pricing";
import { getSettings, type SettingKey } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };
const Section = ({ id, title, intro, keys, children }: { id: string; title: string; intro?: ReactNode; keys: SettingKey[]; children: ReactNode }) => (
  <section id={id} className="card scroll-mt-6 p-5"><h2 className="text-xl">{title}</h2>{intro && <p className="mt-1 text-muted">{intro}</p>}
    <ActionForm action={updateSettings} className="mt-4 grid gap-4"><input type="hidden" name="$keys" value={keys.join(",")} />{children}<Submit className="btn btn-gold justify-self-start">Save</Submit></ActionForm></section>
);
/** Names the plans on sale that an offer would sell for less than they cost. */
const Losses = ({ list }: { list: { name: string; plan: string; left: number }[] }) => list.length > 0 && (
  <Notice tone="warn">At these numbers {list.length === 1 ? "one plan sells" : `${list.length} plans sell`} at a loss, before payment fees: {list.slice(0, 6).map((x) => `${x.name}, ${x.plan} (−${rupees(-x.left)})`).join("; ")}{list.length > 6 && `; and ${list.length - 6} more`}.</Notice>
);
export default async function SettingsPage() {
  await requireStaff("admin");
  const [s, costed] = await Promise.all([getSettings(), db.select({ name: products.name, plan: variants.name, pricePaise: variants.pricePaise, costPaise: variants.costPaise }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(and(eq(products.status, "active"), eq(variants.active, true), isNotNull(variants.costPaise)))]);
  const losses = (o: Parameters<typeof afterOffer>[1]) => costed.map((v) => ({ ...v, left: afterOffer({ pricePaise: v.pricePaise, costPaise: v.costPaise! }, o) })).filter((v) => v.left < 0).sort((a, b) => a.left - b.left);
  const two = "grid gap-4 sm:grid-cols-2";
  return (
    <div className="max-w-4xl"><Head title="Settings" />
      <div className="grid gap-6">
        <Section id="store" title="Store" keys={["storeName", "tagline", "heroTitle", "heroText", "announcement"]}><div className={two}><Field name="storeName" label="Store name" defaultValue={s.storeName} maxLength={60} /><Field name="tagline" label="Tagline" defaultValue={s.tagline} maxLength={160} /></div><Field name="heroTitle" label="Home page headline" defaultValue={s.heroTitle} maxLength={80} /><Field name="heroText" label="Text under the headline" as="textarea" rows={2} defaultValue={s.heroText} maxLength={240} hint="Promise only what every product does." /><Field name="announcement" label="Notice at the top of every page" defaultValue={s.announcement} maxLength={200} hint="Leave empty to hide it." /></Section>
        <Section id="business" title="Business and contact details" intro="These appear in the footer, on invoices and in the legal pages. Indian e-commerce rules require your legal name, address, customer care contact and Grievance Officer to be shown." keys={["legalName", "address", "jurisdiction", "supportEmail", "supportPhone", "whatsapp", "supportHours", "grievanceOfficer", "udyam", "community", "adminAlertEmail"]}>
          <div className={two}><Field name="legalName" label="Legal business name" defaultValue={s.legalName} /><Field name="grievanceOfficer" label="Grievance Officer" defaultValue={s.grievanceOfficer} hint="Name and designation" /></div><Field name="address" label="Registered address" as="textarea" rows={2} defaultValue={s.address} />
          <div className={two}><Field name="supportEmail" label="Support email" type="email" defaultValue={s.supportEmail} /><Field name="supportPhone" label="Support phone" type="tel" defaultValue={s.supportPhone} /><Field name="whatsapp" label="WhatsApp number" type="tel" defaultValue={s.whatsapp} hint="With country code. Adds a chat link." /><Field name="supportHours" label="Support hours" defaultValue={s.supportHours} /><Field name="jurisdiction" label="City whose courts apply" defaultValue={s.jurisdiction} hint="Used in the terms" /><Field name="udyam" label="Udyam number" defaultValue={s.udyam} placeholder="UDYAM-MH-12-0123456" className="uppercase" hint="Shown with a link to check it on the government site" /><Field name="community" label="WhatsApp group or channel link" type="url" defaultValue={s.community} placeholder="https://" /><Field name="adminAlertEmail" label="Send alerts to" type="email" defaultValue={s.adminAlertEmail} hint="New orders to deliver, low stock, support messages" /></div></Section>
        <Section id="payments" title="Payments" keys={["razorpayEnabled", "upiEnabled", "upiId", "upiName"]}>
          <Notice tone={razorpayReady() ? "good" : "warn"}>{razorpayReady() ? "Razorpay keys are set on the server." : "Razorpay is not connected. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET on your server, then restart it."}</Notice>
          <Check name="razorpayEnabled" defaultChecked={s.razorpayEnabled}>Offer Razorpay at checkout: UPI, cards, net banking and wallets</Check>
          <p className="text-muted">In Razorpay, add this webhook address: <code className="break-all rounded bg-tint px-1.5 py-0.5 text-ink">{APP_URL}/api/webhooks/razorpay</code> with the events payment.captured, order.paid, payment.failed, refund.processed and refund.failed.{razorpayReady() && !RAZORPAY.webhookSecret && " The webhook secret is still missing."}</p>
          <Check name="upiEnabled" defaultChecked={s.upiEnabled}>Offer UPI QR. You check each payment and approve it by hand</Check>
          <div className={two}><Field name="upiId" label="UPI ID" defaultValue={s.upiId} placeholder="name@bank" /><Field name="upiName" label="Name on the UPI account" defaultValue={s.upiName} /></div></Section>
        <Section id="tax" title="Tax and invoices" intro="Prices include GST. Fill this in only if you are registered; until then invoices show no tax." keys={["gstin", "gstRate", "sellerState", "invoicePrefix"]}><div className={two}><Field name="gstin" label="GSTIN" defaultValue={s.gstin} maxLength={15} className="uppercase" /><Field name="gstRate" label="GST rate (%)" type="number" min={0} max={40} defaultValue={s.gstRate} hint="Ask your accountant which rate applies" /><Field name="sellerState" label="Your state" as="select" defaultValue={s.sellerState}><option value="">Choose</option>{INDIAN_STATES.map((x) => <option key={x}>{x}</option>)}</Field><Field name="invoicePrefix" label="Invoice number starts with" defaultValue={s.invoicePrefix} maxLength={10} /></div></Section>
        <Section id="referrals" title="Refer and earn" keys={["referralEnabled", "referralDiscountPercent", "referralRewardPaise", "referralMinOrderPaise"]}>{s.referralEnabled && <Losses list={losses({ percent: s.referralDiscountPercent, rewardPaise: s.referralRewardPaise, minPaise: s.referralMinOrderPaise })} />}<Check name="referralEnabled" defaultChecked={s.referralEnabled}>Let customers invite friends</Check><div className="grid gap-4 sm:grid-cols-3"><Field name="referralDiscountPercent" label="Friend's discount (%)" type="number" min={0} max={90} defaultValue={s.referralDiscountPercent} hint="First order only" /><Field name="referralRewardPaise" label="Reward (₹)" inputMode="decimal" defaultValue={s.referralRewardPaise / 100} hint="Paid as store credit" /><Field name="referralMinOrderPaise" label="Smallest order (₹)" inputMode="decimal" defaultValue={s.referralMinOrderPaise / 100} /></div></Section>
        <Section id="combo" title="Combo offer" intro="Takes a percentage off when a customer buys several different products together. It does not add up with discount codes. Check your smallest profit first: this comes out of it." keys={["comboPercent", "comboMin"]}>{s.comboPercent > 0 && <Losses list={losses({ percent: s.comboPercent })} />}<div className="grid gap-4 sm:grid-cols-3"><Field name="comboPercent" label="Discount (%)" type="number" min={0} max={50} defaultValue={s.comboPercent} hint="0 switches it off" /><Field name="comboMin" label="Different products needed" type="number" min={2} max={10} defaultValue={s.comboMin} /></div></Section>
        <Section id="rules" title="Stock and refunds" intro="The refund days are also filled into your refund policy." keys={["lowStockThreshold", "refundWindowDays", "refundProcessDays"]}><div className="grid gap-4 sm:grid-cols-3"><Field name="lowStockThreshold" label="Low stock alert at" type="number" min={0} defaultValue={s.lowStockThreshold} hint="Keys left per plan" /><Field name="refundWindowDays" label="Days to ask for a refund" type="number" min={1} defaultValue={s.refundWindowDays} /><Field name="refundProcessDays" label="Working days to pay it" type="number" min={1} defaultValue={s.refundProcessDays} /></div></Section>
        <Section id="security" title="Security" keys={["requireAdmin2fa"]}><Check name="requireAdmin2fa" defaultChecked={s.requireAdmin2fa}>Require 2-step sign-in for everyone who can open this admin area</Check></Section>
      </div>
    </div>
  );
}
