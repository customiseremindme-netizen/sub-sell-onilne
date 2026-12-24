"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db, orders, ticketMessages, tickets } from "@/db";
import { clientIp, getUser, requireUser } from "@/lib/auth";
import { randomCode } from "@/lib/crypto";
import { done, fail, guard, parse, zEmail, zName, type FormState } from "@/lib/form";
import { alertAdmin, flushEmails, queueEmail } from "@/lib/mail";
import { rateLimit, TOO_MANY } from "@/lib/ratelimit";
import { TICKET_CATEGORIES } from "@/lib/tickets";

export async function createTicket(_: FormState, fd: FormData) {
  return guard(async () => {
    if (fd.get("website")) return done("Thanks, we have your message.");
    const u = await getUser();
    const f = parse(z.object({
      name: u ? z.string().optional() : zName, email: u ? z.string().optional() : zEmail,
      category: z.enum(Object.keys(TICKET_CATEGORIES) as [string, ...string[]], "Choose a topic."), order: z.string().trim().max(20).optional(),
      subject: z.string().trim().min(4, "Choose or write what it is about.").max(150), body: z.string().trim().min(10, "Tell us a little more.").max(5000),
    }), fd);
    if (f.bad) return f.bad;
    if (!(await rateLimit(`ticket:${u?.id ?? (await clientIp())}`, u ? 6 : 20, 3600))) return fail(TOO_MANY);
    let orderId: number | null = null;
    if (f.data.order && u) {
      const [o] = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.number, f.data.order), eq(orders.userId, u.id))).limit(1);
      orderId = o?.id ?? null;
    }
    const number = `T-${randomCode(6)}`;
    const name = u?.name ?? f.data.name!, email = u?.email ?? f.data.email!;
    const now = new Date();
    const [{ insertId }] = await db.insert(tickets).values({ number, userId: u?.id, name, email, orderId, category: f.data.category, subject: f.data.subject, createdAt: now, updatedAt: now });
    await db.insert(ticketMessages).values({ ticketId: insertId, userId: u?.id, body: f.data.body });
    await alertAdmin(`New support request ${number}`, [`${name}: ${f.data.subject}`], `/admin/tickets/${number}`, undefined, { push: "A customer wrote to you. Open it to read and reply." });
    await queueEmail({ to: email, subject: `We have your message (${number})`, heading: "We have your message", lines: [`Your reference is ${number}. We reply by email${u ? " and in your account" : ""}.`], cta: u ? { label: "View the conversation", path: `/account/support/${number}` } : undefined });
    after(() => flushEmails());
    if (u) redirect(`/account/support/${number}`);
    return done(`Thanks. Your reference is ${number}, and we will reply to ${email}.`);
  });
}

export async function replyTicket(_: FormState, fd: FormData) {
  return guard(async () => {
    const u = await requireUser("/account/support");
    const [t] = await db.select().from(tickets).where(and(eq(tickets.number, String(fd.get("number"))), eq(tickets.userId, u.id))).limit(1);
    if (!t) return fail("Conversation not found.");
    if (fd.get("close")) { await db.update(tickets).set({ status: "closed", updatedAt: new Date() }).where(eq(tickets.id, t.id)); revalidatePath(`/account/support/${t.number}`); return done("Closed."); }
    const f = parse(z.object({ body: z.string().trim().min(2, "Write a message.").max(5000) }), fd);
    if (f.bad) return f.bad;
    if (!(await rateLimit(`reply:${u.id}`, 20, 3600))) return fail(TOO_MANY);
    await db.insert(ticketMessages).values({ ticketId: t.id, userId: u.id, body: f.data.body });
    await db.update(tickets).set({ status: "open", updatedAt: new Date() }).where(eq(tickets.id, t.id));
    await alertAdmin(`Reply on ${t.number}`, [`${u.name} replied: ${t.subject}`], `/admin/tickets/${t.number}`, undefined, { push: "The customer replied. Open it to read and answer." });
    after(() => flushEmails());
    revalidatePath(`/account/support/${t.number}`);
    return done("Sent.");
  });
}
