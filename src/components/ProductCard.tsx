import Link from "@/components/Link";
import type { Card } from "@/lib/catalog";
import { ACCESS_LABEL, accessOf, arrives, percentOff, rupees, term } from "@/lib/format";
import { Art } from "./Art";
import { QuickAdd } from "./QuickAdd";
import { Chip } from "./ui";

export function ProductCard({ p, member }: { p: Card; member?: boolean }) {
  const open = p.variants.filter((v) => v.stock !== 0), out = !open.length;
  const v = (out ? p.variants : open).reduce((a, b) => (b.pricePaise < a.pricePaise ? b : a));
  const off = percentOff(v), many = p.variants.length > 1;
  return (
    <article className={`tile flex h-full flex-col ${out ? "opacity-65" : ""}`}>
      <Art type={p.type} accent={p.accent} image={p.image} name={p.name} cat={p.cat} label={ACCESS_LABEL[accessOf(p)]} />
      <div className="mt-2.5 flex flex-1 items-start justify-between gap-2 px-0.5">
        <div className="min-w-0">
          {/* The link covers the whole card. The picture already shows the name, so then the text is for screen readers only. */}
          <h3 className={p.image ? "mb-1 text-[1.05rem]" : ""}><Link href={`/product/${p.slug}`} className={p.image ? "after:absolute after:inset-0 after:rounded-2xl" : "absolute inset-0 rounded-2xl"}><span className={p.image ? "" : "sr-only"}>{p.name}</span></Link></h3>
          <p className="flex flex-wrap items-baseline gap-x-2 leading-tight">
            <span className="num text-[1.25rem] font-bold sm:text-[1.4rem]">{many && <span className="text-base font-medium text-muted">from </span>}{v.pricePaise ? rupees(v.pricePaise) : "Free"}</span>
            {off > 0 && <><s className="num text-muted">{rupees(v.comparePaise!)}</s><span className="font-semibold text-good">{off}% off</span></>}
          </p>
          <p className="mt-0.5 text-[.95rem] leading-snug text-muted">{out ? "Sold out for now" : <>{many ? `${p.variants.length} plans` : p.type === "file" ? "Yours to keep" : v.durationDays ? term(v.durationDays) : v.name}<span className="hidden sm:inline">. {arrives(p)}</span></>}</p>
          {member && p.inMembership && <span className="mt-1 inline-block"><Chip tone="good">Included for you</Chip></span>}
        </div>
        {!out && !many && <QuickAdd id={v.id} name={p.name} />}
      </div>
    </article>
  );
}
export const Grid = ({ items, member }: { items: Card[]; member?: boolean }) => (
  <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-3 xl:grid-cols-4">{items.map((p) => <li key={p.id}><ProductCard p={p} member={member} /></li>)}</ul>
);
