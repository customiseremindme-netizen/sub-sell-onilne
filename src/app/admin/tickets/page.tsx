import type { Metadata } from "next";
import Link from "@/components/Link";
import { and, asc, desc, eq, like, or } from "drizzle-orm";
import { Head, likeOf, PAGE_SIZE, pageOf, Pager, str, Table, Tabs } from "@/components/admin";
import { db, tickets } from "@/db";
import { requireStaff } from "@/lib/auth";
import { dayTime } from "@/lib/format";
import { TICKET_CATEGORIES } from "@/lib/tickets";

export const metadata: Metadata = { title: "Support" };
export default async function Tickets({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff();
  const sp = await searchParams, q = str(sp.q), show = (["answered", "closed"].includes(str(sp.show)) ? str(sp.show) : "open") as "open" | "answered" | "closed", page = pageOf(sp.page);
  const rows = await db.select().from(tickets).where(and(eq(tickets.status, show), q ? or(like(tickets.email, likeOf(q)), like(tickets.subject, likeOf(q)), like(tickets.number, likeOf(q))) : undefined)).orderBy(show === "open" ? asc(tickets.updatedAt) : desc(tickets.updatedAt)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
  return (
    <>
      <Head title="Support" intro={show === "open" ? "The longest wait is at the top." : undefined} />
      <Tabs now={show} items={[["/admin/tickets", "Waiting for you", "open"], ["/admin/tickets?show=answered", "Answered", "answered"], ["/admin/tickets?show=closed", "Closed", "closed"]]} />
      <form className="mb-4 flex max-w-xl gap-2"><input type="hidden" name="show" value={show} /><input name="q" type="search" defaultValue={q} aria-label="Search support" placeholder="Email, subject or number" className="field" /><button className="btn btn-brand">Search</button></form>
      <Table head={["Subject", "From", "About", "Last message"]} empty={show === "open" ? "Nobody is waiting for a reply." : "Nothing here."}>
        {rows.slice(0, PAGE_SIZE).map((t) => <tr key={t.id}><td className="min-w-52"><Link className="link" href={`/admin/tickets/${t.number}`}>{t.subject}</Link><span className="num block text-muted">{t.number}</span></td><td>{t.name}<span className="block text-muted">{t.email}</span></td><td>{TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}</td><td className="whitespace-nowrap">{dayTime(t.updatedAt)}</td></tr>)}
      </Table>
      <Pager page={page} more={rows.length > PAGE_SIZE} base="/admin/tickets" q={{ q, show }} />
    </>
  );
}
