"use client";
import { ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { addToCart } from "@/actions/shop";
import { day, rupees, term } from "@/lib/format";
import { ActionForm, Submit, useForm } from "./ActionForm";

type V = { id: number; name: string; pricePaise: number; comparePaise: number | null; durationDays: number | null; warrantyDays: number; maxPerOrder: number; stock: number | null };

/** Plan chooser. `today` comes from the server so the end date matches between server and browser. */
export function Buy({ variants, type, today, compact }: { variants: V[]; type: string; today: number; compact?: boolean }) {
  const [id, setId] = useState((variants.find((v) => v.stock !== 0) ?? variants[0]!).id);
  const [qty, setQty] = useState(1);
  const v = variants.find((x) => x.id === id)!;
  const perMonth = (x: V) => (x.durationDays && x.durationDays >= 60 ? x.pricePaise / (x.durationDays / (x.durationDays % 365 === 0 ? 365 / 12 : 30)) : null);
  const cap = type === "file" || type === "membership" ? 1 : Math.min(v.maxPerOrder, v.stock ?? Infinity);
  const out = v.stock === 0;
  return (
    <ActionForm action={addToCart} hideMessage>
      <input type="hidden" name="variantId" value={id} />
      <fieldset>
        <legend className={variants.length > 1 ? "label" : "sr-only"}>Choose a plan</legend>
        <div className="grid gap-2">
          {variants.map((x) => (
            <label key={x.id} className={`relative flex cursor-pointer items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-gold ${x.id === id ? "border-brand bg-tint" : "border-line hover:border-muted"} ${x.stock === 0 ? "opacity-60" : ""}`}>
              <input type="radio" name="plan" value={x.id} checked={x.id === id} onChange={() => { setId(x.id); setQty(1); }} className="size-4.5 accent-[var(--brand)]" />
              <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{x.name}</span>
                <span className="block text-[.95rem] leading-tight text-muted">{x.stock === 0 ? "Sold out" : perMonth(x) ? `${rupees(Math.round(perMonth(x)! / 100) * 100)} a month` : x.stock !== null && x.stock <= 5 ? `Only ${x.stock} left` : x.name.toLowerCase().includes(term(x.durationDays).toLowerCase()) ? "" : term(x.durationDays)}</span></span>
              <span className="text-right"><span className="num block text-lg font-bold leading-tight">{x.pricePaise ? rupees(x.pricePaise) : "Free"}</span>
                {x.comparePaise && x.comparePaise > x.pricePaise ? <s className="num block text-[.95rem] leading-tight text-muted">{rupees(x.comparePaise)}</s> : null}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-muted" aria-live="polite">
        {v.durationDays ? <>Buy today and it runs until <strong className="text-ink">{day(new Date(today + v.durationDays * 86400000))}</strong>. It does not renew by itself.</> : "One payment. Yours to keep."}
      </p>
      {cap > 1 && !out && !compact && (
        <label className="mt-3 flex items-center gap-3 font-semibold">Quantity
          <select name="qty" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="field !w-20">{Array.from({ length: cap }, (_, i) => <option key={i}>{i + 1}</option>)}</select>
        </label>
      )}
      <div className={`mt-4 grid gap-2.5 ${compact ? "" : "sm:grid-cols-2"}`}>
        <Submit name="buy" value="1" disabled={out} className="btn btn-gold !min-h-12 text-lg">{out ? "Sold out" : `Buy now, ${rupees(v.pricePaise * qty)}`}</Submit>
        {!compact && <Submit disabled={out} className="btn btn-line !min-h-12" busy="Adding…"><ShoppingBag size={19} />Add to cart</Submit>}
      </div>
      <Result />
    </ActionForm>
  );
}
function Result() {
  const { state } = useForm();
  if (!state) return null;
  return <p role="status" className={`pop mt-3 rounded-xl px-4 py-3 ${state.ok ? "bg-good-bg text-good" : "bg-bad-bg text-bad"}`}>{state.ok ? <>{state.message} <Link href="/cart" className="font-semibold underline">View cart</Link></> : state.error}</p>;
}
