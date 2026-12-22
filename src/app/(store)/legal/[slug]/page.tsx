import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, pages } from "@/db";
import { day } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { fillIn } from "@/lib/pages";
import { getSettings } from "@/lib/settings";

type P = { params: Promise<{ slug: string }> };
const load = async (p: P["params"]) => (await db.select().from(pages).where(eq(pages.slug, (await p).slug)).limit(1))[0];
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await load(params);
  return { title: p?.title ?? "Not found", alternates: p ? { canonical: `/legal/${p.slug}` } : undefined };
}
export default async function Legal({ params }: P) {
  const p = await load(params);
  if (!p) notFound();
  const s = await getSettings();
  const all = await db.select({ slug: pages.slug, title: pages.title }).from(pages);
  return (
    <div className="wrap grid gap-8 pt-10 lg:grid-cols-[14rem_minmax(0,44rem)] lg:gap-14 lg:pt-14">
      <nav aria-label="Policies" className="order-2 lg:order-1"><ul className="grid gap-1 lg:sticky lg:top-24">{all.map((x) => <li key={x.slug}><Link href={`/legal/${x.slug}`} aria-current={x.slug === p.slug ? "page" : undefined} className={`block rounded-lg px-3 py-2 ${x.slug === p.slug ? "bg-tint font-semibold" : "text-muted hover:bg-tint"}`}>{x.title}</Link></li>)}</ul></nav>
      <article className="order-1 lg:order-2"><h1 className="text-[clamp(2rem,5vw,3rem)]">{p.title}</h1><p className="mb-8 mt-2 text-muted">Last updated {day(p.updatedAt)}</p><Markdown text={fillIn(p.body, s)} /></article>
    </div>
  );
}
