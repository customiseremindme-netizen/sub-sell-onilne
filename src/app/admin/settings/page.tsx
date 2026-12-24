import type { Metadata } from "next";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import QRCode from "qrcode";
import type { ReactNode } from "react";
import { updateSettings } from "@/actions/admin";
import { saveUpi } from "@/actions/connect";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { EmailForm, RazorpayForm } from "@/components/Connect";
import Link from "@/components/Link";
import { Chip, Notice } from "@/components/ui";
import { db, products, variants, webhookEvents } from "@/db";
import { requireStaff } from "@/lib/auth";
import { razorpay, smtp } from "@/lib/connect";
import { APP_URL } from "@/lib/env";
import { dayTime, INDIAN_STATES, rupees } from "@/lib/format";
import { afterOffer } from "@/lib/pricing";
import { getSettings, type SettingKey } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };
type Top = { id: string; title: string; intro?: ReactNode; children: ReactNode };
const Card = ({ id, title, intro, children }: Top) => <section id={id} className="card scroll-mt-6 p-5"><h2 className="text-xl">{title}</h2>{intro && <p className="mt-1 text-muted">{intro}</p>}{children}</section>;
const Section = ({ keys, children, ...top }: Top & { keys: SettingKey[] }) => (
  <Card {...top}><ActionForm action={updateSettings} className="mt-4 grid gap-4"><input type="hidden" name="$keys" value={keys.join(",")} />{children}<Submit className="btn btn-gold justify-self-start">Save</Submit></ActionForm></Card>
);
const JUMP = [["store", "Store"], ["business", "Business"], ["payments", "Payments"], ["email", "Email"], ["tax", "Tax"], ["referrals", "Refer and earn"], ["combo", "Combo"], ["rules", "Stock and refunds"], ["security", "Security"]];
/** Names the plans on sale that an offer would sell for less than they cost. */
const Losses = ({ list }: { list: { name: string; plan: string; left: number }[] }) => list.length > 0 && (
  <Notice tone="warn">At these numbers {list.length === 1 ? "one plan sells" : `${list.length} plans sell`} at a loss, before payment fees: {list.slice(0, 6).map((x) => `${x.name}, ${x.plan} (−${rupees(-x.left)})`).join("; ")}{list.length > 6 && `; and ${list.length - 6} more`}.</Notice>
);
export default async function SettingsPage() {
  await requireStaff("admin");
  const [s, rzp, mail, [hook], costed] = await Promise.all([getSettings(), razorpay(), smtp(), db.select({ at: webhookEvents.receivedAt }).from(webhookEvents).where(eq(webhookEvents.provider, "razorpay")).orderBy(desc(webhookEvents.receivedAt)).limit(1), db.select({ name: products.name, plan: variants.name, pricePaise: variants.pricePaise, costPaise: variants.costPaise }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(and(eq(products.status, "active"), eq(variants.active, true), isNotNull(variants.costPaise)))]);
  const losses = (o: Parameters<typeof afterOffer>[1]) => costed.map((v) => ({ ...v, left: afterOffer({ pricePaise: v.pricePaise, costPaise: v.costPaise! }, o) })).filter((v) => v.left < 0).sort((a, b) => a.left - b.left);
  const two = "grid gap-4 sm:grid-cols-2";
  const upiQr = s.upiId ? await QRCode.toDataURL(`upi://pay?pa=${encodeURIComponent(s.upiId)}&pn=${encodeURIComponent(s.upiName || s.storeName)}&cu=INR`, { margin: 1, width: 256 }) : "";
  return (
    <div className="max-w-4xl"><Head title="Settings" />
      <nav aria-label="Sections" className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">{JUMP.map(([id, t]) => <a key={id} href={`#${id}`} className="whitespace-nowrap rounded-full border border-line bg-surface px-3.5 py-1.5 font-medium hover:border-brand">{t}</a>)}</nav>
      <div className="grid gap-6">
        <Section id="store" title="Store" keys={["storeName", "tagline", "heroTitle", "heroText", "announcement"]}><div className={two}><Field name="storeName" label="Store name" defaultValue={s.storeName} maxLength={60} /><Field name="tagline" label="Tagline" defaultValue={s.tagline} maxLength={160} /></div><Field name="heroTitle" label="Home page headline" defaultValue={s.heroTitle} maxLength={80} /><Field name="heroText" label="Text under the headline" as="textarea" rows={2} defaultValue={s.heroText} maxLength={240} hint="Promise only what every product does." /><Field name="announcement" label="Notice at the top of every page" defaultValue={s.announcement} maxLength={200} hint="Leave empty to hide it." /></Section>
        <Section id="business" title="Business and contact details" intro="These appear in the footer, on invoices and in the legal pages. Indian e-commerce rules require your legal name, address, customer care contact and Grievance Officer to be shown." keys={["legalName", "address", "jurisdiction", "supportEmail", "supportPhone", "whatsapp", "supportHours", "grievanceOfficer", "udyam", "community", "adminAlertEmail"]}>
          <div className={two}><Field name="legalName" label="Legal business name" defaultValue={s.legalName} /><Field name="grievanceOfficer" label="Grievance Officer" defaultValue={s.grievanceOfficer} hint="Name and designation" /></div><Field name="address" label="Registered address" as="textarea" rows={2} defaultValue={s.address} />
          <div className={two}><Field name="supportEmail" label="Support email" type="email" defaultValue={s.supportEmail} /><Field name="supportPhone" label="Support phone" type="tel" defaultValue={s.supportPhone} /><Field name="whatsapp" label="WhatsApp number" type="tel" defaultValue={s.whatsapp} hint="With country code. Adds a chat link." /><Field name="supportHours" label="Support hours" defaultValue={s.supportHours} /><Field name="jurisdiction" label="City whose courts apply" defaultValue={s.jurisdiction} hint="Used in the terms" /><Field name="udyam" label="Udyam number" defaultValue={s.udyam} placeholder="UDYAM-MH-12-0123456" className="uppercase" hint="Shown with a link to check it on the government site" /><Field name="community" label="WhatsApp group or channel link" type="url" defaultValue={s.community} placeholder="https://" /><Field name="adminAlertEmail" label="Send alerts to" type="email" defaultValue={s.adminAlertEmail} hint="New orders to deliver, low stock, support messages" /></div></Section>
        <Card id="payments" title="Payments" intro="Turn on at least one way to pay. You can offer both.">
          <div className="mt-5 grid gap-4"><h3 className="flex items-center gap-3 text-lg">UPI QR code <Chip tone={s.upiEnabled && s.upiId ? "good" : "plain"}>{s.upiEnabled && s.upiId ? "On" : "Off"}</Chip></h3>
            <p className="text-muted">The quickest start. Customers scan the code, pay and type the reference. You check your bank and approve each order by hand.</p>
            <ActionForm action={saveUpi} resetOnOk className="grid gap-4"><Check name="upiEnabled" defaultChecked={s.upiEnabled}>Offer UPI QR at checkout</Check>
              <div className={two}><Field name="upiId" label="UPI ID" defaultValue={s.upiId} placeholder="name@bank" autoComplete="off" /><Field name="upiName" label="Name on the UPI account" defaultValue={s.upiName} /><Field name="current" label="Your password for this shop" type="password" autoComplete="current-password" hint="Needed only when you change the UPI ID." /></div>
              <Submit className="btn btn-gold justify-self-start">Save UPI</Submit></ActionForm>
            {upiQr && <div className="flex flex-wrap items-center gap-4 rounded-xl bg-tint p-4"><img src={upiQr} alt={`UPI code for ${s.upiId}`} className="w-32 rounded-lg bg-white p-1.5" /><p className="min-w-0 flex-1 basis-56"><strong className="block">Check it once</strong>Scan this with a UPI app. The name it shows must be yours. A mistake in the UPI ID would send customers&apos; money to someone else.</p></div>}</div>
          <div className="mt-7 grid gap-4 border-t border-line pt-6"><h3 className="flex flex-wrap items-center gap-3 text-lg">Razorpay <Chip tone={!rzp.ready ? "plain" : rzp.test ? "warn" : "good"}>{!rzp.ready ? "Not connected" : rzp.test ? "Test mode" : "Connected"}</Chip></h3>
            <p className="text-muted">UPI, cards, net banking and wallets. Payments confirm themselves, so orders move on without you.</p>
            {rzp.ready && <p>Key <code className="rounded bg-tint px-1.5 py-0.5">{rzp.keyId}</code>{rzp.at && `, connected ${dayTime(new Date(rzp.at))}`}. {!rzp.webhookSecret ? "The webhook is still missing." : hook ? `Razorpay last reported to this shop on ${dayTime(hook.at)}.` : "Razorpay has not reported to this shop yet. That happens with the first payment."}</p>}
            {rzp.ready && rzp.test && <Notice tone="warn">These are test keys, so no real money moves. Only you and your staff see Razorpay at checkout until you connect live keys.</Notice>}
            <RazorpayForm keyId={rzp.keyId} saved={rzp.saved} url={`${APP_URL}/api/webhooks/razorpay`} />
            {rzp.ready && <ActionForm action={updateSettings} className="grid gap-3"><input type="hidden" name="$keys" value="razorpayEnabled" /><Check name="razorpayEnabled" defaultChecked={s.razorpayEnabled}>Offer Razorpay at checkout</Check><Submit className="btn btn-line justify-self-start">Save</Submit></ActionForm>}</div>
        </Card>
        <Card id="email" title="Email" intro="Order confirmations, renewal reminders and password resets are sent from this address.">
          <div className="mt-4 grid gap-4">{mail.ready ? <Notice tone="good">Connected. Emails are sent from {mail.from || mail.user} through {mail.host}.</Notice> : <Notice tone="warn">Not connected yet, so customers get no emails and cannot reset a password.</Notice>}
            <EmailForm ready={mail.ready} saved={mail.saved} />
            {mail.ready && <p className="text-muted">Every email is listed under <Link className="link" href="/admin/activity?show=email">Activity, Emails</Link>. You can send a test from there.</p>}</div>
        </Card>
        <Section id="tax" title="Tax and invoices" intro="Prices include GST. Fill this in only if you are registered; until then invoices show no tax." keys={["gstin", "gstRate", "sellerState", "invoicePrefix"]}><div className={two}><Field name="gstin" label="GSTIN" defaultValue={s.gstin} maxLength={15} className="uppercase" /><Field name="gstRate" label="GST rate (%)" type="number" min={0} max={40} defaultValue={s.gstRate} hint="Ask your accountant which rate applies" /><Field name="sellerState" label="Your state" as="select" defaultValue={s.sellerState}><option value="">Choose</option>{INDIAN_STATES.map((x) => <option key={x}>{x}</option>)}</Field><Field name="invoicePrefix" label="Invoice number starts with" defaultValue={s.invoicePrefix} maxLength={10} /></div></Section>
        <Section id="referrals" title="Refer and earn" keys={["referralEnabled", "referralDiscountPercent", "referralRewardPaise", "referralMinOrderPaise"]}>{s.referralEnabled && <Losses list={losses({ percent: s.referralDiscountPercent, rewardPaise: s.referralRewardPaise, minPaise: s.referralMinOrderPaise })} />}<Check name="referralEnabled" defaultChecked={s.referralEnabled}>Let customers invite friends</Check><div className="grid gap-4 sm:grid-cols-3"><Field name="referralDiscountPercent" label="Friend's discount (%)" type="number" min={0} max={90} defaultValue={s.referralDiscountPercent} hint="First order only" /><Field name="referralRewardPaise" label="Reward (₹)" inputMode="decimal" defaultValue={s.referralRewardPaise / 100} hint="Paid as store credit" /><Field name="referralMinOrderPaise" label="Smallest order (₹)" inputMode="decimal" defaultValue={s.referralMinOrderPaise / 100} /></div></Section>
        <Section id="combo" title="Combo offer" intro="Takes a percentage off when a customer buys several different products together. It does not add up with discount codes. Check your smallest profit first: this comes out of it." keys={["comboPercent", "comboMin"]}>{s.comboPercent > 0 && <Losses list={losses({ percent: s.comboPercent })} />}<div className="grid gap-4 sm:grid-cols-3"><Field name="comboPercent" label="Discount (%)" type="number" min={0} max={50} defaultValue={s.comboPercent} hint="0 switches it off" /><Field name="comboMin" label="Different products needed" type="number" min={2} max={10} defaultValue={s.comboMin} /></div></Section>
        <Section id="rules" title="Stock and refunds" intro="The refund days are also filled into your refund policy." keys={["lowStockThreshold", "refundWindowDays", "refundProcessDays"]}><div className="grid gap-4 sm:grid-cols-3"><Field name="lowStockThreshold" label="Low stock alert at" type="number" min={0} defaultValue={s.lowStockThreshold} hint="Keys left per plan" /><Field name="refundWindowDays" label="Days to ask for a refund" type="number" min={1} defaultValue={s.refundWindowDays} /><Field name="refundProcessDays" label="Working days to pay it" type="number" min={1} defaultValue={s.refundProcessDays} /></div></Section>
        <Section id="security" title="Security" keys={["requireAdmin2fa"]}><Check name="requireAdmin2fa" defaultChecked={s.requireAdmin2fa}>Require 2-step sign-in for everyone who can open this admin area</Check></Section>
      </div>
    </div>
  );
}
