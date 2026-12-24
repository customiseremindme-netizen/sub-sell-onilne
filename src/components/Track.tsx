"use client";
import { useState } from "react";
import { findOrder, type Found } from "@/actions/track";
import Link from "@/components/Link";
import { ActionForm, Field, Submit } from "./ActionForm";
import { Steps } from "./Steps";
import { ItemChip, OrderChip } from "./ui";

/** `chat` opens WhatsApp with the order number already written. Without it people get the contact form. */
export function Track({ chat, mail }: { chat: string; mail: boolean }) {
  const [o, set] = useState<Found | null>(null);
  if (!o) return (
    <ActionForm action={findOrder} onOk={(s) => set(s.data!.found as Found)} className="card grid gap-4 p-5 sm:p-7">
      <Field name="number" label="Order number" placeholder="SS-ABCD2345" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} required hint="It is on the page you saw after paying." />
      <Field name="phone" label="Mobile number you ordered with" type="tel" inputMode="tel" autoComplete="tel" maxLength={16} required />
      <Submit className="btn btn-gold !min-h-12 text-lg" busy="Looking…">Find my order</Submit>
    </ActionForm>
  );
  const ask = chat ? <a href={`${chat}${encodeURIComponent(` ${o.number}`)}`} target="_blank" rel="noopener" className="btn btn-line">Ask on WhatsApp</a> : <Link href="/support?topic=delivery" className="btn btn-line">Contact us</Link>;
  return (
    <div className="card pop grid gap-5 p-5 sm:p-7">
      <div><div className="flex flex-wrap items-center gap-3"><h2 className="num text-xl">Order {o.number}</h2><OrderChip s={o.status} /></div><p className="text-muted">Placed {o.placed}</p></div>
      {o.steps.length > 0 && <Steps steps={o.steps} />}
      <ul className="divide-y divide-line border-y border-line">{o.items.map((i, n) => <li key={n} className="flex items-center justify-between gap-4 py-3"><span><strong>{i.name}</strong><span className="block text-muted">{i.plan}</span></span>{o.status !== "pending" && o.status !== "review" && <ItemChip s={i.state} />}</li>)}</ul>
      <div className="grid gap-3">
        <p className="text-muted">{o.hasPassword ? "Codes, links and invoices are in your account." : mail ? "To open it, choose a password. We send the link to the email address you ordered with." : "To open it here, ask us for a link to choose a password."}</p>
        <div className="flex flex-wrap gap-2.5">{o.hasPassword ? <Link href={`/login?next=/account/orders/${o.number}`} className="btn btn-gold">Sign in to open it</Link> : mail && <Link href="/forgot-password" className="btn btn-gold">Choose a password</Link>}{ask}<button type="button" onClick={() => set(null)} className="btn text-muted hover:bg-tint">Find another</button></div>
      </div>
    </div>
  );
}
