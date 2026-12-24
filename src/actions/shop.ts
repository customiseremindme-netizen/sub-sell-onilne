"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, orders, products, users, variants } from "@/db";
import { clientIp, getUser, issueToken, requireUser, startSession } from "@/lib/auth";
import { guestReferrer, readCart, readCoupon, writeCart, writeCoupon } from "@/lib/cart";
import { hashPassword, newToken, randomCode } from "@/lib/crypto";
import { DEMO_PAYMENTS } from "@/lib/env";
import { fail, done, guard, parse, zCheck, zEmail, zId, zMobile, zName, zPhone, type FormState } from "@/lib/form";
import { INDIAN_STATES, rupees, wantsNumber } from "@/lib/format";
import { alertAdmin, flushEmails, queueEmail } from "@/lib/mail";
import { cancelOrder, markPaid, placeOrder, quote } from "@/lib/orders";
import { payMethods } from "@/lib/pay";
import { GSTIN_RE } from "@/lib/pricing";
import { rateLimit, TOO_MANY } from "@/lib/ratelimit";
import { createRzpOrder } from "@/lib/razorpay";
import { getSettings } from "@/lib/settings";

export async function addToCart(_: FormState, fd: FormData) {
  return guard(async () => {
    const f = parse(z.object({ variantId: zId, qty: z.coerce.number().int().min(1).max(50).default(1) }), fd);
    if (f.bad) return f.bad;
    const [v] = await db.select({ id: variants.id }).from(variants).innerJoin(products, eq(products.id, variants.productId))
      .where(and(eq(variants.id, f.data.variantId), eq(variants.active, true), eq(products.status, "active"))).limit(1);
    if (!v) return fail("This plan is no longer available.");
    const cart = await readCart();
    const line = cart.find(([id]) => id === v.id);
    if (line) line[1] += f.data.qty; else cart.push([v.id, f.data.qty]);
    const q = await quote(cart, await getUser());
    const mine = q.lines.find((l) => l.variant.id === v.id);
    if (!mine) return fail("Sorry, this plan is sold out right now.");
    await writeCart(q.lines.map((l) => [l.variant.id, l.qty]));
    if (fd.get("buy")) redirect("/checkout");
    revalidatePath("/", "layout");
    return done(line && mine.qty < line[1] ? "Already in your cart at the most you can buy per order." : "Added to your cart.");
  });
}

export async function setCartQty(variantId: number, qty: number) {
  const n = Number.isInteger(qty) ? Math.max(0, Math.min(50, qty)) : 0;
  const cart = (await readCart()).map(([id, q]) => [id, id === variantId ? n : q] as [number, number]).filter(([, q]) => q > 0);
  await writeCart(cart);
  revalidatePath("/", "layout");
}

export async function applyCoupon(_: FormState, fd: FormData) {
  return guard(async () => {
    if (fd.get("remove")) { await writeCoupon(null); revalidatePath("/checkout"); return done("Code removed."); }
    if (!(await rateLimit(`coupon:${await clientIp()}`, 60, 900))) return fail(TOO_MANY);
    const code = String(fd.get("code") || "").trim().toUpperCase().slice(0, 32);
    if (!code) return fail("Enter a code.");
    const q = await quote(await readCart(), await getUser(), { coupon: code });
    if (q.couponError) return fail(q.couponError);
    await writeCoupon(code);
    revalidatePath("/", "layout");
    return done("Code applied.");
  });
}

const optional = (re: RegExp, msg: string) => z.string().trim().toUpperCase().refine((s) => !s || re.test(s), msg).transform((s) => s || null).nullish().transform((s) => s ?? null);

export async function checkout(_: FormState, fd: FormData) {
  return guard(async () => {
    let user = await getUser();
    const guest = !user, s = await getSettings();
    const f = parse(z.object({
      name: zName, phone: guest ? zMobile : zPhone, email: guest ? zEmail : z.string().optional(),
      state: s.gstin ? z.enum(INDIAN_STATES as [string, ...string[]], "Choose your state.") : z.string().optional(), gstin: optional(GSTIN_RE, "Enter a valid 15-character GSTIN."),
      provider: z.enum(["razorpay", "upi", "demo", "credit"], "Choose how to pay."), useCredit: zCheck.default(false),
      terms: zCheck.default(false).refine(Boolean, "Please accept the terms to place your order."), expectedTotal: z.coerce.number().int().min(0),
    }), fd);
    if (f.bad) return f.bad;
    const { provider } = f.data;
    if (provider === "credit" ? f.data.expectedTotal !== 0 : !(await payMethods(user?.role)).some((m) => m.id === provider)) return fail("That payment method is not available. Please choose another.");
    const cart = await readCart();
    const activation: Record<number, string> = {}, wrong: Record<string, string> = {};
    for (const [k, v] of fd.entries()) { const m = /^activation-(\d+)$/.exec(k); if (m && typeof v === "string") activation[Number(m[1])] = v; }
    // A typing mistake here would activate the plan for a stranger, so check it before any money moves.
    for (const l of (await quote(cart, user)).lines) {
      const id = l.variant.id, typed = (activation[id] ?? "").trim();
      if (l.product.type !== "manual" || !l.product.activationPrompt) continue;
      if (wantsNumber(l.product)) { const n = zMobile.safeParse(typed); if (n.success) activation[id] = n.data; else wrong[`activation-${id}`] = "Enter the 10-digit mobile number."; }
      else if (!typed) wrong[`activation-${id}`] = "Please fill this in.";
      else if (l.product.access === "email" && /e-?mail/i.test(l.product.activationPrompt) && !zEmail.safeParse(typed).success) wrong[`activation-${id}`] = "Enter a valid email address.";
    }
    if (Object.keys(wrong).length) return fail("Please check the highlighted fields.", wrong);

    if (!user) {
      if (!(await rateLimit(`guest:${await clientIp()}`, 40, 3600))) return fail(TOO_MANY);
      const email = f.data.email!;
      const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (taken) return fail("Please check the highlighted fields.", { email: "You already have an account with this email. Sign in first, and your cart will still be here." });
      // The order needs an owner, so make an account that has no usable password yet.
      const [{ insertId }] = await db.insert(users).values({ name: f.data.name, email, phone: f.data.phone, passwordHash: await hashPassword(newToken()), hasPassword: false, referralCode: randomCode(8), referredById: await guestReferrer() });
      await startSession({ id: insertId, role: "customer" });
      [user] = await db.select().from(users).where(eq(users.id, insertId)).limit(1) as [NonNullable<typeof user>];
      const t = await issueToken(insertId, "reset", 7 * 24 * 60);
      await queueEmail({ to: email, subject: `Your ${s.storeName} account`, heading: "Choose a password for your account", lines: ["Your order and everything in it is kept in an account under this email. Choose a password so you can open it from any device. The link works once, for 7 days."], cta: { label: "Choose a password", path: `/reset-password?token=${t}` } });
    }
    if (!(await rateLimit(`checkout:${user.id}`, 15, 900))) return fail(TOO_MANY);
    const o = await placeOrder({
      user, cart, coupon: await readCoupon(), useCredit: f.data.useCredit, provider: f.data.provider,
      billing: { name: f.data.name, phone: f.data.phone, state: f.data.state || null, gstin: f.data.gstin }, activation, expectedTotal: f.data.expectedTotal, ip: await clientIp(),
    });
    after(() => flushEmails());
    if (o.paid) { await writeCart([]); redirect(`/account/orders/${o.number}?new=1`); }
    if (f.data.provider === "razorpay") {
      try {
        const r = await createRzpOrder(o.total, o.number);
        await db.update(orders).set({ providerOrderId: r.id }).where(eq(orders.id, o.id));
      } catch (e) {
        console.error(e);
        await cancelOrder(o.id);
        return fail("The payment service did not respond. You have not been charged. Please try again.");
      }
    }
    await writeCart([]);
    redirect(`/pay/${o.number}`);
  });
}

async function myOpenOrder(number: unknown) {
  const user = await requireUser();
  const [o] = await db.select().from(orders).where(and(eq(orders.number, String(number)), eq(orders.userId, user.id))).limit(1);
  return { user, o };
}

export async function submitUtr(_: FormState, fd: FormData) {
  return guard(async () => {
    const { user, o } = await myOpenOrder(fd.get("number"));
    if (!o || o.provider !== "upi" || o.status !== "pending") return fail("This order is no longer waiting for payment.");
    if (!(await rateLimit(`utr:${user.id}`, 10, 3600))) return fail(TOO_MANY);
    const utr = String(fd.get("utr") || "").replace(/\s/g, "").toUpperCase();
    if (!/^\d{12}$/.test(utr)) return fail("Please check the highlighted fields.", { utr: "Enter the 12-digit UPI reference (UTR) shown in your payment app." });
    const [used] = await db.select({ id: orders.id }).from(orders).where(eq(orders.utr, utr)).limit(1);
    if (used) return fail("Please check the highlighted fields.", { utr: "This reference was already used on another order." });
    await db.update(orders).set({ utr, status: "review" }).where(and(eq(orders.id, o.id), eq(orders.status, "pending")));
    await alertAdmin(`Confirm UPI payment for ${o.number}`, [`${o.billingName} says they paid by UPI, reference ${utr}. Check your bank statement before you approve it.`], `/admin/orders/${o.number}`, undefined, { push: `A customer says they paid ${rupees(o.totalPaise)} by UPI. Check your bank, then approve the order.` });
    after(() => flushEmails());
    redirect(`/account/orders/${o.number}`);
  });
}

export async function simulatePayment(_: FormState, fd: FormData) {
  return guard(async () => {
    if (!DEMO_PAYMENTS) return fail("Test payments are switched off.");
    const { o } = await myOpenOrder(fd.get("number"));
    if (!o || o.provider !== "demo") return fail("Order not found.");
    await markPaid(o.id, { provider: "demo", paymentId: `demo_${o.number}`, amountPaise: o.totalPaise });
    after(() => flushEmails());
    redirect(`/account/orders/${o.number}?new=1`);
  });
}

export async function cancelMyOrder(_: FormState, fd: FormData) {
  return guard(async () => {
    const { o } = await myOpenOrder(fd.get("number"));
    if (!o || !(await cancelOrder(o.id, ["pending"]))) return fail("This order can no longer be cancelled here. Please contact support.");
    redirect(`/account/orders/${o.number}`);
  });
}

