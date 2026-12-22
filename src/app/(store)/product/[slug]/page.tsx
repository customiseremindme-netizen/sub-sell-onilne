import type { Metadata } from "next";
import { BadgeCheck, Clock, RotateCcw, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Art } from "@/components/Art";
import { Buy } from "@/components/Buy";
import { Grid } from "@/components/ProductCard";
import { Notice, Stars } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { getProduct, listProducts, ownedProduct, productReviews } from "@/lib/catalog";
import { APP_URL } from "@/lib/env";
import { day, DELIVERY_LABEL } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { activeMembership } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return { title: "Not found" };
  return { title: p.name, description: p.tagline, alternates: { canonical: `/product/${p.slug}` }, openGraph: { title: p.name, description: p.tagline, images: p.image ? [`/media/${p.image}`] : undefined } };
}

export default async function ProductPage({ params }: P) {
  const p = await getProduct((await params).slug);
  if (!p || !p.variants.length) notFound();
  const [s, user, reviews, all] = await Promise.all([getSettings(), getUser(), productReviews(p.id), listProducts({ type: p.type, limit: 5 })]);
  const owned = user ? await ownedProduct(user.id, p.id) : null;
  const member = user && p.inMembership ? await activeMembership(user.id) : null;
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  const warranty = Math.max(...p.variants.map((v) => v.warrantyDays));
  const covered = p.variants.filter((v) => v.warrantyDays > 0), sameWarranty = p.variants.every((v) => v.warrantyDays === warranty);
  const prices = p.variants.map((v) => v.pricePaise / 100);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.tagline, url: `${APP_URL}/product/${p.slug}`, ...(p.image ? { image: `${APP_URL}/media/${p.image}` } : {}),
    offers: { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, availability: p.variants.some((v) => v.stock !== 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
    ...(reviews.length ? { aggregateRating: { "@type": "AggregateRating", ratingValue: avg.toFixed(1), reviewCount: reviews.length } } : {}),
  };
  const facts: [typeof Clock, string, string][] = [
    [Clock, DELIVERY_LABEL[p.type], p.type === "manual" ? "We set this up on your own account and email you when it is done." : "It is in your account as soon as your payment is confirmed."],
    ...(warranty ? [[ShieldCheck, sameWarranty ? `${warranty}-day warranty` : covered.length === p.variants.length ? "Warranty on every plan" : "Warranty on some plans", sameWarranty ? "If it stops working in that time we replace it or refund you." : `${covered.map((v) => `${v.name}: ${v.warrantyDays} days`).join(". ")}. If it stops working in that time we replace it or refund you.`] as [typeof Clock, string, string]] : []),
    [RotateCcw, "No automatic renewal", "We remind you before a plan ends. You decide whether to renew."],
  ];
  return (
    <div className="wrap pt-6 lg:pt-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-4 text-muted"><Link href="/shop" className="hover:underline">Shop</Link> / <span aria-current="page" className="text-ink">{p.name}</span></nav>
      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-12">
        <div className="min-w-0">
          <Art type={p.type} accent={p.accent} image={p.image} name={p.name} className="aspect-[16/9] w-full rounded-[1.125rem]" />
          <h1 className="mt-6 text-[clamp(1.9rem,4.4vw,2.9rem)]">{p.name}</h1>
          <p className="mt-2 text-[1.15rem] text-muted">{p.tagline}</p>
          {reviews.length > 0 && <p className="mt-2 flex items-center gap-2"><Stars n={avg} /><a href="#reviews" className="link">{avg.toFixed(1)} from {reviews.length} {reviews.length === 1 ? "review" : "reviews"}</a></p>}
        </div>
        <aside className="lg:sticky lg:top-20 lg:row-span-2">
          {(owned || member) && <div className="mb-3"><Notice tone="good">{owned ? <>You have this{owned.endsAt ? <> until {day(owned.endsAt)}. Buying again adds time after that date</> : ""}. </> : <>This is included in your membership. </>}<Link href="/account/library" className="font-semibold underline">Open it</Link></Notice></div>}
          <div className="card p-5 shadow-card"><Buy variants={p.variants} type={p.type} today={Date.now()} /></div>
          <ul className="mt-5 grid gap-4 px-1">{facts.map(([I, t, d]) => <li key={t} className="flex gap-3"><I size={22} className="mt-0.5 shrink-0 text-brand" /><span><strong className="block leading-snug">{t}</strong><span className="text-muted">{d}</span></span></li>)}</ul>
        </aside>
        <div className="min-w-0"><Markdown text={p.description} />
          <p className="mt-6 text-muted">Refund requests are accepted within {s.refundWindowDays} working days if the product was not delivered or does not work as described. <Link className="link" href="/legal/refunds">Read the refund policy</Link></p>
        </div>
      </div>
      {reviews.length > 0 && <section id="reviews" className="mt-14"><h2 className="mb-5 text-2xl">Reviews</h2><ul className="grid gap-4 md:grid-cols-2">{reviews.map((r) => <li key={r.id} className="card p-5"><p className="flex flex-wrap items-center justify-between gap-2"><Stars n={r.rating} /><span className="flex items-center gap-1 text-good"><BadgeCheck size={17} />Bought this</span></p><p className="mt-2">{r.body}</p><p className="mt-2 text-muted">{r.name.split(" ")[0]}, {day(r.at)}</p></li>)}</ul></section>}
      {all.filter((x) => x.id !== p.id).length > 0 && <section className="mt-16"><h2 className="mb-5 text-2xl">You might also like</h2><Grid items={all.filter((x) => x.id !== p.id).slice(0, 4)} member={Boolean(member)} /></section>}
    </div>
  );
}
