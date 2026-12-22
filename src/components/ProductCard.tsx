import Link from "next/link";
import type { Card } from "@/lib/catalog";
import { DELIVERY_LABEL, rupees, term } from "@/lib/format";
import { Art } from "./Art";
import { Chip } from "./ui";

export function ProductCard({ p, member }: { p: Card; member?: boolean }) {
  const cheapest = p.variants.reduce((a, b) => (b.pricePaise < a.pricePaise ? b : a));
  const out = p.variants.every((v) => v.stock === 0);
  const off = cheapest.comparePaise && cheapest.comparePaise > cheapest.pricePaise ? Math.round((1 - cheapest.pricePaise / cheapest.comparePaise) * 100) : 0;
  return (
    <Link href={`/product/${p.slug}`} className="pass flex h-full flex-col">
      <div className="relative">
        <Art type={p.type} accent={p.accent} image={p.image} name={p.name} className="aspect-[16/9] w-full" />
        {(out || off >= 5) && <span className="absolute left-3 top-3">{out ? <Chip>Sold out</Chip> : <span className="chip bg-surface text-ink">{off}% off</span>}</span>}
      </div>
      <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-3 sm:px-4 sm:pb-4">
        <h3 className="text-[1.06rem] sm:text-[1.2rem]">{p.name}</h3>
        <p className="mt-1 hidden text-muted sm:line-clamp-2">{p.tagline}</p>
        <p className="mt-auto pt-2 text-[.95rem] font-medium leading-snug text-muted">{p.type === "file" ? DELIVERY_LABEL.file : `${DELIVERY_LABEL[p.type]}, ${p.variants.length > 1 ? `${p.variants.length} plans` : term(cheapest.durationDays).toLowerCase()}`}</p>
      </div>
      <div className="tear" />
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-3.5 py-3 sm:px-4">
        {p.variants.length > 1 && <span className="text-muted">from</span>}
        <span className="num text-[1.25rem] font-bold leading-none sm:text-[1.4rem]">{cheapest.pricePaise ? rupees(cheapest.pricePaise) : "Free"}</span>
        {off > 0 && <s className="num text-muted">{rupees(cheapest.comparePaise!)}</s>}
        {member && p.inMembership && <span className="sm:ml-auto"><Chip tone="good">Included</Chip></span>}
      </div>
    </Link>
  );
}
export const Grid = ({ items, member }: { items: Card[]; member?: boolean }) => (
  <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">{items.map((p) => <li key={p.id}><ProductCard p={p} member={member} /></li>)}</ul>
);
