"use client";
import { useState } from "react";
import { saveProduct } from "@/actions/admin";
import type { products } from "@/db/schema";
import { ActionForm, Check, Field, Submit } from "./ActionForm";
import { ACCENTS } from "./Art";

const TYPES = {
  file: ["Download", "You upload files. Buyers download them from their account."],
  key: ["Licence keys or codes", "You paste a list of keys. Each buyer gets their own, instantly."],
  manual: ["Activation by you", "You set it up after payment and add the details the buyer needs."],
  membership: ["Membership", "Buyers get every download you mark as included, while it runs."],
} as const;
type P = typeof products.$inferSelect;

export function ProductForm({ p, cats }: { p?: P; cats: { id: number; name: string }[] }) {
  const [type, setType] = useState<P["type"]>(p?.type ?? "file");
  return (
    <ActionForm action={saveProduct} className="card grid gap-5 p-5"><input type="hidden" name="id" value={p?.id ?? 0} />
      <div className="grid gap-4 sm:grid-cols-2"><Field name="name" label="Name" defaultValue={p?.name} maxLength={120} required /><Field name="slug" label="Web address" defaultValue={p?.slug} maxLength={120} placeholder="Made from the name" hint="Changing it breaks old links." /></div>
      <Field name="tagline" label="One-line summary" defaultValue={p?.tagline} maxLength={200} hint="Shown on cards and in search results." />
      <Field name="description" label="Description" as="textarea" rows={8} defaultValue={p?.description} hint="Use ## for headings, - for lists and **bold**. Say what is included, what it works on, and what is not included." />
      <fieldset><legend className="label">How it is delivered</legend><div className="grid gap-2 sm:grid-cols-2">{(Object.keys(TYPES) as P["type"][]).map((t) => <label key={t} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${type === t ? "border-brand bg-tint" : "border-line"}`}><input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="mt-1 size-5 shrink-0 accent-[var(--brand)]" /><span><strong>{TYPES[t][0]}</strong><span className="block text-muted">{TYPES[t][1]}</span></span></label>)}</div></fieldset>
      {type === "manual" && <Field name="activationPrompt" label="What to ask the buyer at checkout" defaultValue={p?.activationPrompt ?? ""} maxLength={160} placeholder="Email to activate on" hint="Leave empty to ask nothing. Never ask for passwords." />}
      {type === "file" && <Check name="inMembership" defaultChecked={p?.inMembership}>Included in the membership</Check>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="categoryId" label="Category" as="select" defaultValue={String(p?.categoryId ?? "")}><option value="">None</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Field>
        <Field name="accent" label="Cover colour" as="select" defaultValue={p?.accent ?? "plum"}>{Object.keys(ACCENTS).map((a) => <option key={a} value={a}>{a[0]!.toUpperCase() + a.slice(1)}</option>)}</Field>
        {p ? <Field name="status" label="Status" as="select" defaultValue={p.status}><option value="draft">Draft, hidden</option><option value="active">Live in the shop</option><option value="archived">Archived, buyers keep access</option></Field> : <input type="hidden" name="status" value="draft" />}
      </div>
      <Field name="image" label="Picture" type="file" accept="image/png,image/jpeg,image/webp" className="py-2" hint="Optional. PNG, JPG or WebP up to 3 MB. Without one, the shop draws a cover." />
      {p?.image && <Check name="removeImage">Remove the current picture</Check>}
      <Check name="featured" defaultChecked={p?.featured}>Show on the home page</Check>
      <Submit className="btn btn-gold justify-self-start">{p ? "Save" : "Create draft and add plans"}</Submit>
    </ActionForm>
  );
}
