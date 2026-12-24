import type { Metadata } from "next";
import { after } from "next/server";
import Link from "@/components/Link";
import { Grid } from "@/components/ProductCard";
import { SearchBox, SortSelect } from "@/components/SearchBox";
import { Empty } from "@/components/ui";
import { clientIp, getUser } from "@/lib/auth";
import { listCategories, listProducts, noteMissing, searchProducts } from "@/lib/catalog";
import { activeMembership } from "@/lib/orders";

type Q = { q?: string; category?: string; sort?: string };
const one = (v: unknown) => (typeof v === "string" ? v : undefined);

export async function generateMetadata({ searchParams }: { searchParams: Promise<Q> }): Promise<Metadata> {
  const { category, q } = await searchParams;
  const c = category && (await listCategories()).find((x) => x.slug === category);
  return { title: c ? c.name : "Shop", description: c ? c.description ?? undefined : "Streaming, music, sports, AI and learning plans on your own account.", alternates: { canonical: c ? `/shop?category=${c.slug}` : "/shop" }, robots: q ? { index: false } : undefined };
}

export default async function Shop({ searchParams }: { searchParams: Promise<Q> }) {
  const raw = await searchParams;
  const f = { q: one(raw.q)?.trim(), category: one(raw.category), sort: one(raw.sort) };
  const [found, cats, user] = await Promise.all([f.q ? searchProducts(f.q, f) : listProducts(f).then((items) => ({ items, exact: true })), listCategories(), getUser()]);
  const { items, exact } = found, none = Boolean(f.q) && !items.length;
  const [member, popular] = await Promise.all([user ? activeMembership(user.id).then(Boolean) : false, none ? listProducts({ limit: 4 }) : []]);
  if (none) { const ip = await clientIp(); after(() => noteMissing(f.q!, ip)); }
  const href = (category?: string) => { const u = new URLSearchParams(Object.entries({ category, sort: f.sort }).filter((x): x is [string, string] => Boolean(x[1]))).toString(); return u ? `/shop?${u}` : "/shop"; };
  const pill = "whitespace-nowrap rounded-full border px-4 py-2 font-medium transition-colors";
  const on = "border-brand bg-brand text-brand-ink", off = "border-line bg-surface hover:border-brand";
  const all = !f.category && !f.q;
  return (
    <div className="wrap pt-8 lg:pt-12">
      <h1 className="text-[clamp(2rem,5vw,3rem)] wrap-anywhere">{f.q ? <>Results for “{f.q.slice(0, 60)}”</> : cats.find((c) => c.slug === f.category)?.name ?? "All plans"}</h1>
      <div id="search" className="mt-5 md:hidden"><SearchBox /></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <nav aria-label="Categories" className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 [scrollbar-width:none] max-lg:w-[calc(100%+2rem)] lg:flex-wrap">
          <Link href={href()} aria-current={all ? "true" : undefined} className={`${pill} ${all ? on : off}`}>All</Link>
          {cats.map((c) => <Link key={c.slug} href={href(c.slug)} aria-current={f.category === c.slug ? "true" : undefined} className={`${pill} ${f.category === c.slug ? on : off}`}>{c.name} <span className="num opacity-70">{c.n}</span></Link>)}
        </nav>
        {items.length > 3 && <SortSelect {...f} />}
      </div>
      <div className="mt-6">
        {f.q && !exact && items.length > 0 && <p className="mb-5 text-muted">No plan matches all of that. These are the closest.</p>}
        {items.length ? <Grid items={items} member={member} /> : f.q ? <Empty title={`We do not sell “${f.q.slice(0, 40)}” yet`} href={`/support?topic=other&about=${encodeURIComponent(f.q.slice(0, 60))}`} cta="Ask us for it">Send us a message and we will check whether we can offer it.</Empty>
          : f.category ? <Empty title="Nothing here yet" href="/shop" cta="Show all plans">Look through everything we sell.</Empty>
          : <Empty title="Our first plans are coming soon" href="/support" cta="Ask us a question">We are checking each plan before we sell it. Come back soon.</Empty>}
        {popular.length > 0 && <section className="mt-12"><h2 className="mb-5 text-2xl">Popular plans</h2><Grid items={popular} member={member} /></section>}
      </div>
    </div>
  );
}
