import { eq, inArray } from "drizzle-orm";
import { creditLedger, db, grants, orderItems, orders, reviews, ticketMessages, tickets } from "@/db";
import { audit, getUser } from "@/lib/auth";
import { rateLimit } from "@/lib/ratelimit";

/** Gives customers a copy of their data, as the Digital Personal Data Protection Act expects. */
export async function GET() {
  const u = await getUser();
  if (!u) return new Response("Please sign in.", { status: 401 });
  if (!(await rateLimit(`export:${u.id}`, 5, 3600))) return new Response("Please try again later.", { status: 429 });
  const mine = await db.select().from(orders).where(eq(orders.userId, u.id));
  const threads = await db.select().from(tickets).where(eq(tickets.userId, u.id));
  const ids = <T extends { id: number }>(r: T[]) => [0, ...r.map((x) => x.id)];
  const items = await db.select().from(orderItems).where(inArray(orderItems.orderId, ids(mine)));
  const messages = await db.select({ ticketId: ticketMessages.ticketId, fromSupport: ticketMessages.isStaff, body: ticketMessages.body, at: ticketMessages.createdAt }).from(ticketMessages).where(inArray(ticketMessages.ticketId, ids(threads)));
  await audit(u, "account.export");
  const data = {
    exportedAt: new Date(),
    profile: { name: u.name, email: u.email, phone: u.phone, joined: u.createdAt, emailConfirmed: u.emailVerifiedAt },
    orders: mine.map(({ adminNote: _a, ...o }) => ({ ...o, items: items.filter((i) => i.orderId === o.id).map(({ deliveryEnc: _d, costPaise: _c, ...i }) => i) })),
    subscriptions: await db.select().from(grants).where(eq(grants.userId, u.id)),
    storeCredit: await db.select().from(creditLedger).where(eq(creditLedger.userId, u.id)),
    reviews: await db.select().from(reviews).where(eq(reviews.userId, u.id)),
    support: threads.map((t) => ({ ...t, messages: messages.filter((m) => m.ticketId === t.id) })),
  };
  return new Response(JSON.stringify(data, null, 2), { headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="my-data.json"', "cache-control": "private, no-store" } });
}
