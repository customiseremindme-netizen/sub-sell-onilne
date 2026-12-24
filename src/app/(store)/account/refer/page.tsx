import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { Copy } from "@/components/Copy";
import { Share } from "@/components/Share";
import { creditLedger, db, users } from "@/db";
import { requireUser } from "@/lib/auth";
import { APP_URL } from "@/lib/env";
import { day, rupees } from "@/lib/format";
import { creditBalance } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Refer and earn" };
export default async function Refer() {
  const s = await getSettings();
  if (!s.referralEnabled) notFound();
  const u = await requireUser("/account/refer");
  const link = `${APP_URL}/?ref=${u.referralCode}`;
  const [balance, history, [friends], [rewards]] = await Promise.all([
    creditBalance(u.id), db.select().from(creditLedger).where(eq(creditLedger.userId, u.id)).orderBy(desc(creditLedger.id)).limit(50),
    db.select({ n: sql<number>`count(*)` }).from(users).where(eq(users.referredById, u.id)),
    db.select({ n: sql<number>`count(*)` }).from(creditLedger).where(and(eq(creditLedger.userId, u.id), eq(creditLedger.reason, "Referral reward"))),
  ]);
  return (
    <>
      <h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Refer and earn</h1>
      <p className="mt-2 max-w-2xl text-[1.1rem] text-muted">Your friend gets {s.referralDiscountPercent}% off their first order. When they spend {rupees(s.referralMinOrderPaise)} or more on it, you get {rupees(s.referralRewardPaise)} store credit.</p>
      <div className="card overflow-hidden mt-6 max-w-2xl"><div className="p-5"><p className="label">Your invite link</p><div className="flex flex-wrap items-center gap-3"><code className="min-w-0 flex-1 basis-60 break-all text-[1.05rem]">{link}</code><span className="flex flex-wrap gap-2"><Copy text={link} label="Copy link" /><a href={`https://wa.me/?text=${encodeURIComponent(`${s.referralDiscountPercent}% off your first order at ${s.storeName}: ${link}`)}`} target="_blank" rel="noopener" className="btn btn-line btn-sm"><MessageCircle size={17} />WhatsApp</a><Share url={link} title={s.storeName} text={`${s.referralDiscountPercent}% off your first order`} /></span></div></div><div className="border-t border-line" />
        <dl className="grid grid-cols-3 gap-4 p-5">{([["Friends joined", String(friends!.n)], ["First orders", String(rewards!.n)], ["Your credit", rupees(balance)]] as const).map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="num text-2xl font-bold">{v}</dd></div>)}</dl></div>
      <p className="mt-3 max-w-2xl text-muted">Store credit pays for anything in the shop. It cannot be withdrawn as cash and does not expire.</p>
      {history.length > 0 && <section className="mt-8 max-w-2xl"><h2 className="mb-3 text-xl">Credit history</h2><ul className="card divide-y divide-line">{history.map((h) => <li key={h.id} className="flex justify-between gap-4 px-5 py-3"><span>{h.reason}<span className="block text-muted">{day(h.createdAt)}</span></span><span className={`num font-bold ${h.amountPaise > 0 ? "text-good" : ""}`}>{h.amountPaise > 0 ? "+" : ""}{rupees(h.amountPaise)}</span></li>)}</ul></section>}
    </>
  );
}
