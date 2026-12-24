import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db, orders } from "@/db";
import { getUser, sameOrigin } from "@/lib/auth";
import { flushEmails } from "@/lib/mail";
import { markPaid } from "@/lib/orders";
import { fetchRzpPayment, validCheckoutSignature } from "@/lib/razorpay";

const Body = z.object({ razorpay_order_id: z.string().max(64), razorpay_payment_id: z.string().max(64), razorpay_signature: z.string().max(200) });

/** Called by the browser when Razorpay reports success. Nothing the browser says is trusted on its own. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user || !(await sameOrigin())) return Response.json({ ok: false }, { status: 403 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success || !(await validCheckoutSignature(b.data.razorpay_order_id, b.data.razorpay_payment_id, b.data.razorpay_signature))) {
    return Response.json({ ok: false }, { status: 400 });
  }
  const [o] = await db.select().from(orders).where(and(eq(orders.providerOrderId, b.data.razorpay_order_id), eq(orders.userId, user.id))).limit(1);
  if (!o) return Response.json({ ok: false }, { status: 404 });
  try {
    const p = await fetchRzpPayment(b.data.razorpay_payment_id);
    if (p.order_id !== o.providerOrderId || p.currency !== "INR") return Response.json({ ok: false }, { status: 400 });
    if (p.status === "captured") await markPaid(o.id, { provider: "razorpay", paymentId: p.id, amountPaise: p.amount });
    // "authorized" payments are captured by Razorpay a moment later and arrive through the webhook.
  } catch (e) {
    console.error("verify", o.number, e); // the webhook or the background job will finish it
  }
  after(() => flushEmails());
  return Response.json({ ok: true, number: o.number });
}
