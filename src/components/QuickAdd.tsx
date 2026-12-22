"use client";
import { Check, Plus } from "lucide-react";
import { useActionState } from "react";
import { addToCart } from "@/actions/shop";

/** Puts a single-plan product in the cart from its card. The cart count in the header is the lasting confirmation. */
export function QuickAdd({ id, name }: { id: number; name: string }) {
  const [state, go, busy] = useActionState(addToCart, null);
  return (
    <form action={go} className="relative z-10">
      <input type="hidden" name="variantId" value={id} />
      <button disabled={busy} aria-label={`Add ${name} to cart`} className={`grid size-11 place-items-center rounded-full transition-colors ${state?.ok ? "bg-good-bg text-good" : "bg-tint hover:bg-gold hover:text-gold-ink"} ${busy ? "opacity-50" : ""}`}>{state?.ok ? <Check size={20} /> : <Plus size={20} />}</button>
      <span role="status" className="sr-only">{state?.ok ? state.message : state?.error}</span>
    </form>
  );
}
