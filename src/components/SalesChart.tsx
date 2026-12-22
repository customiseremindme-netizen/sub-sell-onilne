"use client";
import { useEffect, useRef, useState } from "react";
import { rupees } from "@/lib/format";

type D = { day: string; label: string; paise: number; orders: number };
const nice = (max: number) => { if (max <= 0) return 100_00; const p = 10 ** Math.floor(Math.log10(max)); return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= max)!; };
const short = (paise: number) => { const r = paise / 100; return r >= 1e7 ? `₹${+(r / 1e7).toFixed(1)} Cr` : r >= 1e5 ? `₹${+(r / 1e5).toFixed(1)} L` : r >= 1000 ? `₹${+(r / 1000).toFixed(1)}K` : `₹${r}`; };

/** Daily sales, one series. Bars are focusable, and the same numbers are available as a table. */
export function SalesChart({ data }: { data: D[] }) {
  const [on, setOn] = useState<number | null>(null);
  // Drawn at the width it is shown, so labels keep their size on a phone.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e!.contentRect.width)))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const top = nice(Math.max(...data.map((d) => d.paise)));
  const H = 220, L = 52, B = 26, T = 10, ph = H - B - T, step = (W - L) / data.length, w = Math.min(18, step - 2);
  const y = (v: number) => T + ph - (v / top) * ph;
  const h = on === null ? null : data[on]!;
  return (
    <div>
      <div ref={box} className="relative" onPointerLeave={() => setOn(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="group" aria-label="Sales for each of the last 30 days">
          {[0, 0.5, 1].map((f) => <g key={f}><line x1={L} x2={W} y1={y(top * f)} y2={y(top * f)} stroke="var(--line)" /><text x={L - 8} y={y(top * f) + 4} textAnchor="end" fontSize="14" fill="var(--muted)" className="num">{short(top * f)}</text></g>)}
          {data.map((d, i) => { const x = L + i * step + (step - w) / 2, by = y(d.paise), bh = T + ph - by, r = Math.min(4, bh, w / 2); return (
            <g key={d.day} tabIndex={0} role="img" aria-label={`${d.label}: ${rupees(d.paise)}, ${d.orders} orders`} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} className="outline-none">
              <rect x={L + i * step} y={T} width={step} height={ph} fill={on === i ? "var(--tint)" : "transparent"} />
              {bh > 0 && <path d={`M${x} ${T + ph}V${by + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${T + ph}z`} fill="var(--chart)" />}
              {(data.length - 1 - i) % (W < 480 ? 10 : 7) === 0 ? <text x={x + w / 2} y={H - 7} textAnchor={i > data.length - 3 ? "end" : "middle"} fontSize="14" fill="var(--muted)">{d.label}</text> : null}
            </g>); })}
        </svg>
        {h && <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-lg border border-line bg-surface px-3 py-2 shadow-card" style={{ left: `${Math.min(W < 480 ? 55 : 78, Math.max(0, ((L + on! * step) / W) * 100 - 8))}%` }}><strong className="num block">{rupees(h.paise)}</strong><span className="whitespace-nowrap text-muted">{h.label}, {h.orders} {h.orders === 1 ? "order" : "orders"}</span></div>}
      </div>
      <details className="mt-2"><summary className="link inline-block">Show as a table</summary><div className="mt-2 max-h-64 overflow-auto"><table className="tbl"><thead><tr><th>Day</th><th className="!text-right">Orders</th><th className="!text-right">Sales</th></tr></thead><tbody>{[...data].reverse().map((d) => <tr key={d.day}><td>{d.label}</td><td className="num text-right">{d.orders}</td><td className="num text-right">{rupees(d.paise)}</td></tr>)}</tbody></table></div></details>
    </div>
  );
}
