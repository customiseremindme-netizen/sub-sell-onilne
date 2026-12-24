"use server";
import { eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, orderItems, orders, products, users, type Fulfilment, type OrderStatus } from "@/db";
import { clientIp, getUser } from "@/lib/auth";
import { done, fail, guard, parse, zMobile, type FormState } from "@/lib/form";
import { dayTime } from "@/lib/format";
import { rateLimit, TOO_MANY } from "@/lib/ratelimit";
import { orderSteps, type Step } from "@/lib/steps";

export type Found = { number: string; placed: string; status: OrderStatus; steps: Step[]; hasPassword: boolean; items: { name: string; plan: string; state: Fulfilment }[] };

/** Order numbers get copied with spaces, in small letters or without the SS in front. */
const zNumber = z.string().transform((s) => `SS-${s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^SS(?=.{8}$)/, "")}`).pipe(z.string().regex(/^SS-[A-Z0-9]{8}$/, "Enter the order number, like SS-ABCD2345."));

/** Tells someone without a password how their order is doing. Codes, links and contact details stay behind the sign-in. */
export async function findOrder(_: FormState, fd: FormData) {
  return guard(async () => {
    const f = parse(z.object({ number: zNumber, phone: zMobile }), fd);
    if (f.bad) return f.bad;
    if (!(await rateLimit(`track-ip:${await clientIp()}`, 30, 900)) || !(await rateLimit(`track:${f.data.number}`, 10, 3600))) return fail(TOO_MANY);
    const [r] = await db.select({ o: orders, hasPassword: users.hasPassword }).from(orders).innerJoin(users, eq(users.id, orders.userId)).where(eq(orders.number, f.data.number)).limit(1);
    // One answer for a wrong number and for a wrong mobile, so this page cannot be used to test either.
    if (!r || (r.o.billingPhone ?? "").replace(/\D/g, "").slice(-10) !== f.data.phone) return fail("No order has this number together with this mobile number. Check both, or contact us.");
    const { o } = r;
    if ((await getUser())?.id === o.userId) redirect(`/account/orders/${o.number}`);
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
    const when = new Map((await db.select({ id: products.id, t: products.deliveryTime }).from(products).where(inArray(products.id, items.map((i) => i.productId)))).map((p) => [p.id, p.t]));
    const found: Found = {
      number: o.number, placed: dayTime(o.createdAt), status: o.status, hasPassword: r.hasPassword,
      // The payment reference is only for the person who is signed in.
      steps: o.status === "pending" ? [] : orderSteps({ ...o, utr: null }, items.map((i) => ({ fulfilment: i.fulfilment, when: when.get(i.productId) }))),
      items: items.map((i) => ({ name: i.productName, plan: i.variantName, state: i.fulfilment })),
    };
    return done("", { found });
  });
}
