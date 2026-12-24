import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { db, orders, webhookEvents } from "@/db";
import { alertAdmin, flushEmails } from "@/lib/mail";
import { markPaid, refundOrder } from "@/lib/orders";
import { validWebhookSignature, type RzpPayment } from "@/lib/razorpay";

type Event = { event: string; payload?: { payment?: { entity: RzpPayment & { amount_refunded?: number } } } };

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 200_000 || !(await validWebhookSignature(raw, req.headers.get("x-razorpay-signature") || ""))) return new Response("Bad signature", { status: 400 });
  const evt = JSON.parse(raw) as Event;
  const eventId = (req.headers.get("x-razorpay-event-id") || "").slice(0, 80);
  if (eventId) {
    const [seen] = await db.select({ e: webhookEvents.eventId }).from(webhookEvents).where(and(eq(webhookEvents.provider, "razorpay"), eq(webhookEvents.eventId, eventId))).limit(1);
    if (seen) return Response.json({ ok: true, duplicate: true });
  }
  const p = evt.payload?.payment?.entity;
  const [o] = p?.order_id ? await db.select().from(orders).where(eq(orders.providerOrderId, p.order_id)).limit(1) : [];
  if (o && p) {
    if ((evt.event === "payment.captured" || evt.event === "order.paid") && p.status === "captured" && p.currency === "INR") {
      await markPaid(o.id, { provider: "razorpay", paymentId: p.id, amountPaise: p.amount });
    } else if (evt.event === "refund.processed" && o.paidAt && p.amount_refunded) {
      await refundOrder(o.id, { money: 0, credit: 0, revoke: false, gatewayTotal: p.amount_refunded });
    } else if (evt.event === "refund.failed") {
      await alertAdmin(`Refund failed on ${o.number}`, ["Razorpay could not complete a refund. Check it in your Razorpay dashboard."], `/admin/orders/${o.number}`);
    }
  }
  // Recorded last: if anything above failed, Razorpay's retry is processed again.
  if (eventId) await db.insert(webhookEvents).ignore().values({ provider: "razorpay", eventId, type: evt.event.slice(0, 60) });
  after(() => flushEmails());
  return Response.json({ ok: true });
}
