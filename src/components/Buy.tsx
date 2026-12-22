"use client";
import { ShoppingBag } from "lucide-react";
import Link from "@/components/Link";
import { useEffect, useRef, useState } from "react";
import { addToCart } from "@/actions/shop";
import { day, percentOff, rupees, term } from "@/lib/format";
import { ActionForm, Submit, useForm } from "./ActionForm";

type V = { id: number; name: string; pricePaise: number; comparePaise: number | null; durationDays: number | null; warrantyDays: number; maxPerOrder: number; stock: number | null };

/** Plan chooser. `today` comes from the server so the end date matches between server and browser. */
export function Buy({ variants, type, today }: { variants: V[]; type: string; today: number }) {
  const [id, setId] = useState((variants.find((v) => v.stock !== 0) ?? variants[0]!).id);
  const [qty, setQty] = useState(1);
  const [away, setAway] = useState(false);
  const buttons = useRef<HTMLDivElement>(null);
  // On a phone the price and button stay reachable once the real ones have scrolled out of view.
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setAway(!e!.isIntersecting));
    if (buttons.current) io.observe(buttons.current);
    return () => io.disconnect();
  }, []);
  const v = variants.find((x) => x.id === id)!;
  const perMonth = (x: V) => (x.durationDays && x.durationDays >= 60 ? x.pricePaise / (x.durationDays / (x.durationDays % 365 === 0 ? 365 / 12 : 30)) : null);
  const cap = type === "file" || type === "membership" ? 1 : Math.min(v.maxPerOrder, v.stock ?? Infinity);
  const out = v.stock === 0, saves = percentOff(v) ? (v.comparePaise! - v.pricePaise) * qty : 0;
  const note = (x: V) => x.stock === 0 ? "Sold out" : [perMonth(x) ? `${rupees(Math.round(perMonth(x)! / 100) * 100)} a month` : x.durationDays && !x.name.toLowerCase().includes(term(x.durationDays).toLowerCase()) ? term(x.durationDays) : "", x.stock !== null && x.stock <= 5 ? `only ${x.stock} left` : ""].filter(Boolean).join(", ");
  return (
    <ActionForm action={addToCart} hideMessage>
      <input type="hidden" name="variantId" value={id} />
      <fieldset>
        <legend className={variants.length > 1 ? "label" : "sr-only"}>Choose a plan</legend>
        <div className="grid gap-2">
          {variants.map((x) => (
            <label key={x.id} className={`relative flex cursor-pointer items-center gap-3 rounded-xl border-2 px-3.5 py-2.5 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-gold ${x.id === id ? "border-brand bg-tint" : "border-line hover:border-muted"} ${x.stock === 0 ? "opacity-60" : ""}`}>
              <input type="radio" name="plan" value={x.id} checked={x.id === id} onChange={() => { setId(x.id); setQty(1); }} className="size-4.5 accent-[var(--brand)]" />
              <span className="min-w-0 flex-1"><span className="block font-semibold leading-tight">{x.name}</span>{note(x) && <span className="block text-[.95rem] leading-tight text-muted">{note(x)}</span>}</span>
              <span className="text-right"><span className="num block text-lg font-bold leading-tight">{x.pricePaise ? rupees(x.pricePaise) : "Free"}</span>
                {percentOff(x) > 0 && <s className="num block text-[.95rem] leading-tight text-muted">{rupees(x.comparePaise!)}</s>}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-muted" aria-live="polite">
        {saves > 0 && <strong className="text-good">You save {rupees(saves)} on the official price. </strong>}
        {v.durationDays ? <>Start today and it runs until about <strong className="text-ink">{day(new Date(today + v.durationDays * 86400000))}</strong>. We never charge you again.</> : "One payment, nothing to renew."}
      </p>
      {cap > 1 && !out && (
        <label className="mt-3 flex items-center gap-3 font-semibold">Quantity
          <select name="qty" value={qty} onChange={(e) => setQty(Number(e.target.value))} className="field !w-20">{Array.from({ length: cap }, (_, i) => <option key={i}>{i + 1}</option>)}</select>
        </label>
      )}
      <div ref={buttons} className="mt-4 grid gap-2.5 sm:grid-cols-2">
        <Submit name="buy" value="1" disabled={out} className="btn btn-gold !min-h-12 text-lg">{out ? "Sold out" : v.pricePaise ? `Buy now, ${rupees(v.pricePaise * qty)}` : "Get it free"}</Submit>
        <Submit disabled={out} className="btn btn-line !min-h-12" busy="Adding…"><ShoppingBag size={19} />Add to cart</Submit>
      </div>
      <Result />
      {!out && <div inert={!away} className={`no-print fixed inset-x-0 bottom-0 z-50 flex items-center gap-3 border-t border-line bg-surface px-4 pb-[calc(.7rem+env(safe-area-inset-bottom))] pt-2.5 transition-transform duration-200 md:hidden ${away ? "" : "translate-y-full"}`}>
        <span className="min-w-0 flex-1 leading-tight"><strong className="num block text-xl">{rupees(v.pricePaise * qty)}</strong><span className="block truncate text-[.95rem] text-muted">{v.name}</span></span>
        <Submit name="buy" value="1" className="btn btn-gold !min-h-12 px-7 text-lg">Buy now</Submit>
      </div>}
    </ActionForm>
  );
}
function Result() {
  const { state } = useForm();
  if (!state) return null;
  return <div role="status" className={`pop mt-3 rounded-xl px-4 py-3 ${state.ok ? "bg-good-bg text-good" : "bg-bad-bg text-bad"}`}>{state.ok ? <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span>{state.message}</span><span className="flex gap-4"><Link href="/shop" className="font-semibold underline">Keep browsing</Link><Link href="/cart" className="font-semibold underline">View cart</Link></span></p> : state.error}</div>;
}
