import type { ticketMessages } from "@/db";
import { dayTime } from "@/lib/format";

export const Thread = ({ messages, me, them }: { messages: (typeof ticketMessages.$inferSelect)[]; me: "staff" | "customer"; them: string }) => (
  <ol className="grid gap-3">{messages.map((m) => { const mine = m.isStaff === (me === "staff"); return <li key={m.id} className={`max-w-[88%] rounded-2xl px-4 py-3 ${mine ? "justify-self-end bg-tint" : "justify-self-start border border-line bg-surface"}`}><p className="text-[.95rem] text-muted">{mine ? "You" : them}, {dayTime(m.createdAt)}</p><p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p></li>; })}</ol>
);
