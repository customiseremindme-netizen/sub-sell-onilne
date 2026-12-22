import type { Metadata } from "next";
import { Search } from "lucide-react";
import Link from "@/components/Link";
import { Grid } from "@/components/ProductCard";
import { Empty } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { listCategories, listProducts } from "@/lib/catalog";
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
  const f = { q: one(raw.q), category: one(raw.category), sort: one(raw.sort) };
  const [items, cats, user] = await Promise.all([listProducts(f), listCategories(), getUser()]);
  const member = user ? Boolean(await activeMembership(user.id)) : false;
  const href = (p: Partial<Q>) => { const u = new URLSearchParams(Object.entries({ ...f, ...p }).filter(([, v]) => v) as [string, string][]).toString(); return u ? `/shop?${u}` : "/shop"; };
  const pill = "whitespace-nowrap rounded-full border px-4 py-2 font-medium transition-colors";
  const on = "border-brand bg-brand text-brand-ink", off = "border-line bg-surface hover:border-brand";
  return (
    <div className="wrap pt-8 lg:pt-12">
      <h1 className="text-[clamp(2rem,5vw,3rem)]">{f.q ? <>Results for “{f.q.slice(0, 60)}”</> : cats.find((c) => c.slug === f.category)?.name ?? "All plans"}</h1>
      <form id="search" action="/shop" role="search" className="mt-6 flex flex-wrap gap-2.5">
        <div className="relative min-w-0 flex-1 basis-64"><Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" /><input name="q" type="search" defaultValue={f.q} aria-label="Search plans" placeholder="Search a plan or app" className="field !pl-10" /></div>
        {f.category && <input type="hidden" name="category" value={f.category} />}
        <select name="sort" aria-label="Sort by" defaultValue={f.sort ?? ""} className="field !w-auto"><option value="">Our order</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option><option value="name">Name</option></select>
        <button className="btn btn-brand">Show</button>
      </form>
      <nav aria-label="Categories" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        <Link href={href({ category: undefined })} className={`${pill} ${f.category ? off : on}`}>All</Link>
        {cats.map((c) => <Link key={c.slug} href={href({ category: c.slug })} aria-current={f.category === c.slug ? "true" : undefined} className={`${pill} ${f.category === c.slug ? on : off}`}>{c.name} <span className="num opacity-70">{c.n}</span></Link>)}
      </nav>
      <div className="mt-6">
        {items.length ? <Grid items={items} member={member} /> : f.q || f.category ? <Empty title="Nothing matches that yet" href="/shop" cta="Show all products">Try a shorter word, or look through everything we sell.</Empty>
          : <Empty title="Our first plans are coming soon" href="/support" cta="Ask us a question">We are checking each plan before we sell it. Come back soon.</Empty>}
      </div>
    </div>
  );
}
