import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { createTicket } from "@/actions/support";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Honeypot } from "@/components/ui";
import { db, orders } from "@/db";
import { getUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { TICKET_CATEGORIES } from "@/lib/tickets";

export const metadata: Metadata = { title: "Contact us", alternates: { canonical: "/support" } };

export default async function Support({ searchParams }: { searchParams: Promise<{ order?: string; topic?: string }> }) {
  const [s, u, q] = await Promise.all([getSettings(), getUser(), searchParams]);
  const mine = u ? await db.select({ number: orders.number }).from(orders).where(eq(orders.userId, u.id)).orderBy(desc(orders.id)).limit(20) : [];
  return (
    <div className="wrap grid gap-10 pt-10 lg:grid-cols-[1fr_1.4fr] lg:gap-16 lg:pt-14">
      <div>
        <h1 className="text-[clamp(2rem,5vw,3rem)]">Contact us</h1>
        <p className="mt-3 text-[1.15rem] text-muted">Tell us what happened and we will sort it out. For a product that stopped working, choose the order so we can check it straight away.</p>
        <dl className="mt-8 grid gap-4">
          {([["Hours", s.supportHours], ["Email", s.supportEmail], ["Phone", s.supportPhone], ["WhatsApp", s.whatsapp], ["Grievance Officer", s.grievanceOfficer], ["Address", s.address]] as const).filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt className="font-semibold">{k}</dt><dd className="text-muted">{k === "Email" ? <a className="link" href={`mailto:${v}`}>{v}</a> : k === "WhatsApp" ? <a className="link" rel="noopener" href={`https://wa.me/${v.replace(/\D/g, "")}`}>{v}</a> : k === "Phone" ? <a className="link" href={`tel:${v.replace(/[^\d+]/g, "")}`}>{v}</a> : v}</dd></div>
          ))}
        </dl>
      </div>
      <ActionForm action={createTicket} resetOnOk className="card grid gap-4 self-start p-5 sm:p-7">
        <Honeypot />
        {!u && <div className="grid gap-4 sm:grid-cols-2"><Field name="name" label="Your name" autoComplete="name" /><Field name="email" label="Email" type="email" autoComplete="email" /></div>}
        <Field name="category" label="What is this about?" as="select" defaultValue={q.topic && q.topic in TICKET_CATEGORIES ? q.topic : ""}><option value="" disabled>Choose a topic</option>{Object.entries(TICKET_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Field>
        {mine.length > 0 && <Field name="order" label="Order (optional)" as="select" defaultValue={mine.some((m) => m.number === q.order) ? q.order : ""}><option value="">Not about an order</option>{mine.map((m) => <option key={m.number}>{m.number}</option>)}</Field>}
        <Field name="subject" label="Subject" maxLength={150} />
        <Field name="body" label="What happened?" as="textarea" maxLength={5000} hint="Please do not include passwords or card numbers." />
        <Submit className="btn btn-gold !min-h-12 justify-self-start px-8">Send message</Submit>
      </ActionForm>
    </div>
  );
}
