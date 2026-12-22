import type { Metadata } from "next";
import Link from "@/components/Link";
import { desc, eq, inArray } from "drizzle-orm";
import { Empty, OrderChip } from "@/components/ui";
import { db, orderItems, orders } from "@/db";
import { requireUser } from "@/lib/auth";
import { day, rupees } from "@/lib/format";

export const metadata: Metadata = { title: "Orders" };
export default async function Orders() {
  const u = await requireUser("/account/orders");
  const list = await db.select().from(orders).where(eq(orders.userId, u.id)).orderBy(desc(orders.id)).limit(100);
  const items = await db.select({ o: orderItems.orderId, n: orderItems.productName }).from(orderItems).where(inArray(orderItems.orderId, [0, ...list.map((x) => x.id)]));
  return (
    <>
      <h1 className="mb-6 text-[clamp(1.8rem,4vw,2.5rem)]">Orders</h1>
      {!list.length ? <Empty title="No orders yet" href="/shop" cta="Browse the shop" /> : (
        <ul className="card divide-y divide-line">{list.map((o) => <li key={o.id}><Link href={`/account/orders/${o.number}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-tint"><span className="min-w-0 flex-1 basis-48"><strong className="line-clamp-1">{items.filter((i) => i.o === o.id).map((i) => i.n).join(", ")}</strong><span className="num text-muted">{o.number}, {day(o.createdAt)}</span></span><OrderChip s={o.status} /><span className="num w-20 text-right font-bold">{rupees(o.totalPaise)}</span></Link></li>)}</ul>
      )}
    </>
  );
}
