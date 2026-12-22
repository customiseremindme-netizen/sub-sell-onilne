import type { Metadata } from "next";
import Link from "@/components/Link";
import { and, desc, eq, exists, inArray, isNotNull, like, or } from "drizzle-orm";
import { Head, likeOf, PAGE_SIZE, pageOf, Pager, str, Table, Tabs } from "@/components/admin";
import { ItemChip, OrderChip } from "@/components/ui";
import { db, orderItems, orders, type OrderStatus } from "@/db";
import { requireStaff } from "@/lib/auth";
import { dayTime, rupees } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };
const PROVIDER = { razorpay: "Razorpay", upi: "UPI", demo: "Test", credit: "Store credit" };
export default async function Orders({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireStaff();
  const sp = await searchParams, q = str(sp.q), show = str(sp.show) || "all", page = pageOf(sp.page);
  const status: Record<string, OrderStatus[]> = { paid: ["paid", "partially_refunded"], unpaid: ["pending"], refunded: ["refunded", "partially_refunded"], cancelled: ["cancelled"] };
  const todo = or(eq(orders.status, "review"), and(isNotNull(orders.paidAt), exists(db.select({ i: orderItems.id }).from(orderItems).where(and(eq(orderItems.orderId, orders.id), inArray(orderItems.fulfilment, ["awaiting_manual", "awaiting_stock"]))))));
  const rows = await db.select().from(orders).where(and(show === "todo" ? todo : status[show] ? inArray(orders.status, status[show]!) : undefined, q ? or(like(orders.number, likeOf(q)), like(orders.email, likeOf(q)), like(orders.billingName, likeOf(q)), like(orders.utr, likeOf(q)), like(orders.providerPaymentId, likeOf(q)), like(orders.invoiceNo, likeOf(q))) : undefined)).orderBy(desc(orders.id)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
  const list = rows.slice(0, PAGE_SIZE);
  const items = await db.select().from(orderItems).where(inArray(orderItems.orderId, [0, ...list.map((o) => o.id)]));
  return (
    <>
      <Head title="Orders">{me.role === "admin" && <a href="/api/admin/export" className="btn btn-line">Export to CSV</a>}</Head>
      <Tabs now={show} items={[["/admin/orders", "All", "all"], ["/admin/orders?show=todo", "Needs action", "todo"], ["/admin/orders?show=paid", "Paid", "paid"], ["/admin/orders?show=unpaid", "Unpaid", "unpaid"], ["/admin/orders?show=refunded", "Refunded", "refunded"], ["/admin/orders?show=cancelled", "Cancelled", "cancelled"]]} />
      <form className="mb-4 flex max-w-xl gap-2"><input type="hidden" name="show" value={show} /><input name="q" type="search" defaultValue={q} aria-label="Search orders" placeholder="Order, customer, invoice or payment reference" className="field" /><button className="btn btn-brand">Search</button></form>
      <Table head={["Order", "Customer", "Items", "Status", ["Total", "right"]]} empty="No orders match.">
        {list.map((o) => { const its = items.filter((i) => i.orderId === o.id), late = its.find((i) => i.fulfilment.startsWith("awaiting")); return (
          <tr key={o.id}><td><Link href={`/admin/orders/${o.number}`} className="link num">{o.number}</Link><span className="block whitespace-nowrap text-muted">{dayTime(o.createdAt)}</span></td><td>{o.billingName}<span className="block text-muted">{o.email}</span></td>
            <td className="min-w-44">{its.map((i) => i.productName).join(", ")}</td><td><span className="flex flex-wrap gap-1"><OrderChip s={o.status} />{late && <ItemChip s={late.fulfilment} />}</span></td><td className="num text-right"><strong>{rupees(o.totalPaise)}</strong><span className="block text-muted">{PROVIDER[o.provider]}</span></td></tr>); })}
      </Table>
      <Pager page={page} more={rows.length > PAGE_SIZE} base="/admin/orders" q={{ q, show }} />
    </>
  );
}
