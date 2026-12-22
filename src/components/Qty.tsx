"use client";
import { Trash2 } from "lucide-react";
import { useTransition } from "react";
import { setCartQty } from "@/actions/shop";

export function Qty({ id, qty, max, name }: { id: number; qty: number; max: number; name: string }) {
  const [busy, go] = useTransition();
  const set = (n: number) => go(() => setCartQty(id, n));
  return (
    <div className={`flex items-center gap-2 ${busy ? "opacity-50" : ""}`}>
      {max > 1 && <select aria-label={`Quantity of ${name}`} disabled={busy} value={qty} onChange={(e) => set(Number(e.target.value))} className="field !min-h-10 !w-18 !py-1">{Array.from({ length: max }, (_, i) => <option key={i}>{i + 1}</option>)}</select>}
      <button type="button" disabled={busy} onClick={() => set(0)} aria-label={`Remove ${name}`} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-bad-bg hover:text-bad"><Trash2 size={19} /></button>
    </div>
  );
}
