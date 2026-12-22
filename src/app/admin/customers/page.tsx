import type { Metadata } from "next";
import Link from "@/components/Link";
import { desc, inArray, like, ne, or, and, sql } from "drizzle-orm";
import { Head, likeOf, PAGE_SIZE, pageOf, Pager, str, Table, Tabs } from "@/components/admin";
import { Chip } from "@/components/ui";
import { db, orders, users } from "@/db";
import { requireStaff } from "@/lib/auth";
import { day, rupees } from "@/lib/format";

export const metadata: Metadata = { title: "Customers" };
export default async function Customers({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff("admin");
  const sp = await searchParams, q = str(sp.q), show = str(sp.show) || "all", page = pageOf(sp.page);
  const rows = await db.select().from(users).where(and(ne(users.status, "deleted"), show === "team" ? inArray(users.role, ["staff", "admin"]) : undefined, q ? or(like(users.email, likeOf(q)), like(users.name, likeOf(q)), like(users.phone, likeOf(q))) : undefined)).orderBy(desc(users.id)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
  const list = rows.slice(0, PAGE_SIZE);
  const spent = await db.select({ u: orders.userId, n: sql<number>`count(*)`, paise: sql<number>`sum(${orders.totalPaise} - ${orders.refundedPaise})` }).from(orders).where(and(inArray(orders.userId, [0, ...list.map((u) => u.id)]), sql`${orders.paidAt} IS NOT NULL`)).groupBy(orders.userId);
  return (
    <>
      <Head title="Customers" />
      <Tabs now={show} items={[["/admin/customers", "Everyone", "all"], ["/admin/customers?show=team", "Team", "team"]]} />
      <form className="mb-4 flex max-w-xl gap-2"><input type="hidden" name="show" value={show} /><input name="q" type="search" defaultValue={q} aria-label="Search customers" placeholder="Name, email or phone" className="field" /><button className="btn btn-brand">Search</button></form>
      <Table head={["Customer", "Joined", ["Paid orders", "right"], ["Spent", "right"], ""]} empty="No customers match.">
        {list.map((u) => { const s = spent.find((x) => x.u === u.id); return <tr key={u.id}><td><Link href={`/admin/customers/${u.id}`} className="link">{u.name}</Link><span className="block text-muted">{u.email}</span></td><td className="whitespace-nowrap">{day(u.createdAt)}</td><td className="num text-right">{Number(s?.n ?? 0)}</td><td className="num text-right">{rupees(Number(s?.paise ?? 0))}</td><td><span className="flex flex-wrap gap-1">{u.role !== "customer" && <Chip tone="brand">{u.role === "admin" ? "Administrator" : "Staff"}</Chip>}{u.status === "suspended" && <Chip tone="bad">Suspended</Chip>}{!u.emailVerifiedAt && <Chip>Email not confirmed</Chip>}</span></td></tr>; })}
      </Table>
      <Pager page={page} more={rows.length > PAGE_SIZE} base="/admin/customers" q={{ q, show }} />
    </>
  );
}
