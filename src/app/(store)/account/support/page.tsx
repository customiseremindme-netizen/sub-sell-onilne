import type { Metadata } from "next";
import Link from "@/components/Link";
import { desc, eq } from "drizzle-orm";
import { Chip, Empty } from "@/components/ui";
import { db, tickets } from "@/db";
import { requireUser } from "@/lib/auth";
import { day } from "@/lib/format";

export const metadata: Metadata = { title: "Support" };
export default async function MySupport() {
  const u = await requireUser("/account/support");
  const list = await db.select().from(tickets).where(eq(tickets.userId, u.id)).orderBy(desc(tickets.updatedAt)).limit(100);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Support</h1><Link href="/support" className="btn btn-gold">New message</Link></div>
      {!list.length ? <Empty title="No conversations yet">If something is wrong with an order, open it and choose “Report a problem”.</Empty> : <ul className="card divide-y divide-line">{list.map((t) => <li key={t.id}><Link href={`/account/support/${t.number}`} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-tint"><span><strong>{t.subject}</strong><span className="num block text-muted">{t.number}, updated {day(t.updatedAt)}</span></span><Chip tone={t.status === "answered" ? "good" : t.status === "open" ? "warn" : "plain"}>{t.status === "answered" ? "We replied" : t.status === "open" ? "With us" : "Closed"}</Chip></Link></li>)}</ul>}
    </>
  );
}
