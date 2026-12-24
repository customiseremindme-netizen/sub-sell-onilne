import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { replyTicket } from "@/actions/support";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Refresh } from "@/components/Refresh";
import { Thread } from "@/components/Thread";
import { db, ticketMessages, tickets } from "@/db";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Conversation" };
export default async function Conversation({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const u = await requireUser(`/account/support/${number}`);
  const [t] = await db.select().from(tickets).where(and(eq(tickets.number, number), eq(tickets.userId, u.id))).limit(1);
  if (!t) notFound();
  const messages = await db.select().from(ticketMessages).where(eq(ticketMessages.ticketId, t.id)).orderBy(asc(ticketMessages.id));
  return (
    <div className="max-w-3xl">
      <h1 className="text-[clamp(1.6rem,4vw,2.2rem)]">{t.subject}</h1><p className="num mb-6 text-muted">{t.number}</p>
      <Thread messages={messages} me="customer" them={(await getSettings()).storeName} />
      {t.status !== "closed" && <Refresh every={15} minutes={45} />}
      <ActionForm action={replyTicket} resetOnOk className="card mt-5 grid gap-3 p-5"><input type="hidden" name="number" value={t.number} /><Field name="body" label={t.status === "closed" ? "Reply to open this again" : "Your reply"} as="textarea" maxLength={5000} /><div className="flex gap-2"><Submit className="btn btn-gold">Send</Submit>{t.status !== "closed" && <Submit name="close" value="1" className="btn btn-line">It is solved</Submit>}</div></ActionForm>
    </div>
  );
}
