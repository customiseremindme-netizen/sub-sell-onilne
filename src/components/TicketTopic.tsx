"use client";
import { useState } from "react";
import { ISSUES, TICKET_CATEGORIES } from "@/lib/tickets";
import { Field } from "./ActionForm";

/** For a plan that is not working, picking the problem replaces writing a subject and tells the team what to check first. */
export function TicketTopic({ topic, subject }: { topic?: string; subject?: string }) {
  const [now, set] = useState(topic && topic in TICKET_CATEGORIES ? topic : "");
  return (
    <>
      <Field name="category" label="What is this about?" as="select" value={now} onChange={(e) => set(e.target.value)}><option value="" disabled>Choose a topic</option>{Object.entries(TICKET_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Field>
      {now === "delivery" ? <Field name="subject" label="What is wrong?" as="select" defaultValue=""><option value="" disabled>Choose the closest one</option>{ISSUES.map((x) => <option key={x}>{x}</option>)}</Field> : <Field name="subject" label="Subject" maxLength={150} defaultValue={subject} />}
    </>
  );
}
