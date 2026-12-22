import type { Metadata } from "next";
import Link from "@/components/Link";
import { and, asc, desc, eq, gt, isNotNull, like, lte, or } from "drizzle-orm";
import { changeGrant } from "@/actions/admin";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Head, likeOf, PAGE_SIZE, pageOf, Pager, str, Table, Tabs } from "@/components/admin";
import { Chip } from "@/components/ui";
import { db, grants, orderItems, orders, products, users, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { addDays, DAY, day } from "@/lib/format";

export const metadata: Metadata = { title: "Subscriptions" };
export default async function Subscriptions({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff("admin");
  const sp = await searchParams, q = str(sp.q), show = str(sp.show) || "active", page = pageOf(sp.page), now = new Date();
  const live = and(eq(grants.status, "active"), gt(grants.endsAt, now));
  const rows = await db.select({ g: grants, p: products.name, v: variants.name, u: users.name, email: users.email, number: orders.number }).from(grants).innerJoin(products, eq(products.id, grants.productId)).innerJoin(variants, eq(variants.id, grants.variantId)).innerJoin(users, eq(users.id, grants.userId)).innerJoin(orderItems, eq(orderItems.id, grants.orderItemId)).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(isNotNull(grants.endsAt), show === "active" ? live : show === "soon" ? and(live, lte(grants.endsAt, addDays(now, 7))) : or(eq(grants.status, "expired"), eq(grants.status, "revoked"), lte(grants.endsAt, now)), q ? or(like(users.email, likeOf(q)), like(users.name, likeOf(q)), like(products.name, likeOf(q))) : undefined))
    .orderBy(show === "ended" ? desc(grants.endsAt) : asc(grants.endsAt)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
  return (
    <>
      <Head title="Subscriptions" intro="Plans are prepaid. Customers get a reminder 7 days and 1 day before the end, and renew with one tap. Nothing is charged automatically." />
      <Tabs now={show} items={[["/admin/subscriptions", "Running", "active"], ["/admin/subscriptions?show=soon", "Ending in 7 days", "soon"], ["/admin/subscriptions?show=ended", "Ended", "ended"]]} />
      <form className="mb-4 flex max-w-xl gap-2"><input type="hidden" name="show" value={show} /><input name="q" type="search" defaultValue={q} aria-label="Search subscriptions" placeholder="Customer or product" className="field" /><button className="btn btn-brand">Search</button></form>
      <Table head={["Customer", "Plan", "Ends", "Order", ""]} empty="Nothing here.">
        {rows.slice(0, PAGE_SIZE).map(({ g, ...r }) => <tr key={g.id}><td><Link className="link" href={`/admin/customers/${g.userId}`}>{r.u}</Link><span className="block text-muted">{r.email}</span></td><td>{r.p}<span className="block text-muted">{r.v}</span></td><td className="whitespace-nowrap">{day(g.endsAt)}<span className="block text-muted">{g.status === "revoked" ? <Chip>Ended by you</Chip> : g.startsAt > now ? `Starts ${day(g.startsAt)}` : g.endsAt! > now ? `${Math.ceil((g.endsAt!.getTime() - now.getTime()) / DAY)} days left` : "Ended"}</span></td><td><Link className="link num whitespace-nowrap" href={`/admin/orders/${r.number}`}>{r.number}</Link></td>
          <td><div className="flex justify-end gap-2"><ActionForm action={changeGrant} hideMessage resetOnOk className="flex gap-2"><input type="hidden" name="id" value={g.id} /><input name="days" type="number" min={1} max={3650} required aria-label={`Days to add for ${r.u}`} placeholder="Days" className="field !min-h-9 !w-20 !py-1" /><Submit className="btn btn-line btn-sm" busy="…">Extend</Submit></ActionForm>{g.status === "active" && show !== "ended" && <ActionForm action={changeGrant} hideMessage confirm={`End ${r.p} for ${r.u} now? To return money, use Refund on the order.`}><input type="hidden" name="id" value={g.id} /><input type="hidden" name="end" value="1" /><Submit className="btn btn-bad btn-sm" busy="…">End</Submit></ActionForm>}</div></td></tr>)}
      </Table>
      <Pager page={page} more={rows.length > PAGE_SIZE} base="/admin/subscriptions" q={{ q, show }} />
    </>
  );
}
