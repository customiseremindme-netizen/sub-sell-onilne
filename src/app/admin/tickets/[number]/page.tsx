import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { answerTicket } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { Thread } from "@/components/Thread";
import { Chip } from "@/components/ui";
import { db, orders, ticketMessages, tickets } from "@/db";
import { requireStaff } from "@/lib/auth";
import { TICKET_CATEGORIES } from "@/lib/tickets";

export const metadata: Metadata = { title: "Support" };
export default async function Ticket({ params }: { params: Promise<{ number: string }> }) {
  const me = await requireStaff();
  const [t] = await db.select().from(tickets).where(eq(tickets.number, (await params).number)).limit(1);
  if (!t) notFound();
  const [messages, [o]] = await Promise.all([db.select().from(ticketMessages).where(eq(ticketMessages.ticketId, t.id)).orderBy(asc(ticketMessages.id)), t.orderId ? db.select({ number: orders.number }).from(orders).where(eq(orders.id, t.orderId)).limit(1) : []]);
  return (
    <div className="max-w-3xl">
      <Head title={t.subject} intro={<>{t.name}, {t.email}. {TICKET_CATEGORIES[t.category as keyof typeof TICKET_CATEGORIES] ?? t.category}.{!t.userId && " Sent without an account, so your reply goes by email."}</>}><Chip tone={t.status === "open" ? "warn" : "plain"}>{{ open: "Waiting for you", answered: "Answered", closed: "Closed" }[t.status]}</Chip></Head>
      <p className="mb-5 flex flex-wrap gap-4">{o && <Link className="link" href={`/admin/orders/${o.number}`}>Order {o.number}</Link>}{t.userId && me.role === "admin" && <Link className="link" href={`/admin/customers/${t.userId}`}>Customer</Link>}<Link className="link" href="/admin/tickets">All messages</Link></p>
      <Thread messages={messages} me="staff" them={t.name} />
      <div className="card mt-6 grid gap-3 p-5"><ActionForm action={answerTicket} resetOnOk className="grid gap-3"><input type="hidden" name="number" value={t.number} /><Field name="body" label="Your reply" as="textarea" rows={5} maxLength={5000} /><Submit className="btn btn-gold justify-self-start">Send reply</Submit></ActionForm>
        {t.status !== "closed" && <ActionForm action={answerTicket} hideMessage><input type="hidden" name="number" value={t.number} /><input type="hidden" name="close" value="1" /><Submit className="btn btn-line">Close without replying</Submit></ActionForm>}</div>
    </div>
  );
}
