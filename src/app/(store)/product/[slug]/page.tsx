import type { Metadata } from "next";
import { BadgeCheck, Clock, Hand, MessageCircle, PackageCheck, Plus, RefreshCwOff, ShieldCheck, TriangleAlert, Truck } from "lucide-react";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Art } from "@/components/Art";
import { Buy } from "@/components/Buy";
import { Grid } from "@/components/ProductCard";
import { Share } from "@/components/Share";
import { whatsappLink } from "@/components/Shell";
import { Notice, Stars } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { getProduct, listProducts, ownedProduct, productReviews } from "@/lib/catalog";
import { APP_URL } from "@/lib/env";
import { ACCESS_LABEL, accessOf, arrives, day, percentOff } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { activeMembership } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { picture } from "@/lib/share";

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const [p, s] = await Promise.all([getProduct((await params).slug), getSettings()]);
  if (!p) return { title: "Not found" };
  const images = p.variants.length ? [picture(p, s)] : undefined;
  return { title: p.name, description: p.tagline, alternates: { canonical: `/product/${p.slug}` }, openGraph: { siteName: s.storeName, type: "website", locale: "en_IN", title: p.name, description: p.tagline, url: `/product/${p.slug}`, images }, twitter: { card: "summary_large_image" } };
}
const GIVE = { number: "Your mobile number", email: "Your email address", link: "Nothing", code: "Nothing", file: "Nothing", membership: "Nothing" };

export default async function ProductPage({ params }: P) {
  const p = await getProduct((await params).slug);
  if (!p || !p.variants.length) notFound();
  const [s, user, reviews, near] = await Promise.all([getSettings(), getUser(), productReviews(p.id), listProducts({ category: p.cat ?? undefined, limit: 5 })]);
  const others = near.filter((x) => x.id !== p.id).length >= 2 ? near : [...near, ...(await listProducts({ limit: 8 })).filter((x) => !near.some((n) => n.id === x.id))];
  const like = others.filter((x) => x.id !== p.id && x.type !== "membership").slice(0, 4);
  const owned = user ? await ownedProduct(user.id, p.id) : null;
  const member = user && p.inMembership ? await activeMembership(user.id) : null;
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  const access = accessOf(p), when = arrives(p);
  const days = p.variants.map((v) => v.warrantyDays), warranty = Math.max(...days), same = days.every((d) => d === warranty);
  const perPlan = p.variants.map((v) => `${v.name}: ${v.warrantyDays ? `${v.warrantyDays} days` : "none"}`).join(". ");
  const prices = p.variants.map((v) => v.pricePaise / 100);
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.tagline, url: `${APP_URL}/product/${p.slug}`, ...(p.image ? { image: `${APP_URL}/media/${p.image}` } : {}),
    offers: { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, availability: p.variants.some((v) => v.stock !== 0) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" },
    ...(reviews.length ? { aggregateRating: { "@type": "AggregateRating", ratingValue: avg.toFixed(1), reviewCount: reviews.length } } : {}),
  };
  const asks = p.type === "manual" && p.activationPrompt;
  const facts: [typeof Clock, string, string][] = [
    [Truck, "How you get it", ACCESS_LABEL[access]],
    [Hand, "You give us", asks ? (access === "number" || access === "email" ? GIVE[access] : p.activationPrompt!) : GIVE[access] === "Nothing" ? "Nothing" : GIVE[access]],
    [Clock, "Arrives", when],
    [ShieldCheck, "Warranty", !warranty ? "No warranty" : same ? `${warranty} days` : "Depends on the plan"],
    [RefreshCwOff, "Renewal", p.variants.some((v) => v.durationDays) ? "Never by itself" : "Nothing to renew"],
    [PackageCheck, "Available", p.variants.every((v) => v.stock === 0) ? "Sold out" : p.type === "manual" ? "Yes, set up to order" : "Yes"],
  ];
  const qa: [string, ReactNode][] = [
    ...(access === "number" || access === "email" ? [[`What if I type the wrong ${access === "number" ? "number" : "email"}?`, <>Tell us straight away from <Link className="link" href="/account/orders">your order</Link>. We can change it until the plan is activated. After that it usually cannot be moved, so please check it twice.</>] as [string, ReactNode]] : []),
    ["What if it stops working?", warranty ? <>{same ? `Every plan has a ${warranty}-day warranty.` : `The warranty depends on the plan. ${perPlan}.`} Open the order, choose “Report a problem”, and we replace it or refund you.</> : <>This one has no warranty after it has worked once. If it does not work the first time, tell us within {s.refundWindowDays} working days and we replace it or refund you.</>],
    ["Can I cancel?", <>Yes, for a full refund, until it is delivered or activated. After that a working plan cannot be returned. The <Link className="link" href="/legal/refunds">refund policy</Link> has the details.</>],
  ];
  const chat = whatsappLink(s, `Hi, I have a question about ${p.name}: ${APP_URL}/product/${p.slug}`), invite = user && s.referralEnabled ? `?ref=${user.referralCode}` : "";
  const section = (title: string, body: ReactNode) => <section className="mt-10"><h2 className="mb-3 text-[1.65rem]">{title}</h2>{body}</section>;
  return (
    <div className="wrap pt-5 lg:pt-9">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <nav aria-label="Breadcrumb" className="mb-4 text-muted"><Link href="/shop" className="hover:underline">All plans</Link>{p.cat && <> / <Link href={`/shop?category=${p.cat}`} className="hover:underline">{p.category}</Link></>} / <span aria-current="page" className="text-ink">{p.name}</span></nav>
      <div className="grid gap-x-12 gap-y-7 lg:grid-cols-[1.12fr_1fr] lg:grid-rows-[auto_1fr] lg:items-start">
        <Art type={p.type} accent={p.accent} image={p.image} name={p.name} cat={p.cat} label={ACCESS_LABEL[access]} className="w-full" />
        <div className="min-w-0 lg:sticky lg:top-24 lg:row-span-2">
          <h1 className="text-[clamp(2rem,4.6vw,3.1rem)]">{p.name}</h1>
          <p className="mt-2 text-[1.15rem] text-muted">{p.tagline}</p>
          {reviews.length > 0 && <p className="mt-2 flex items-center gap-2"><Stars n={avg} /><a href="#reviews" className="link">{avg.toFixed(1)} from {reviews.length} {reviews.length === 1 ? "review" : "reviews"}</a></p>}
          {(owned || member) && <div className="mt-4"><Notice tone="good">{owned ? <>You have this{owned.endsAt ? <> until {day(owned.endsAt)}. Buying again adds time after that date</> : ""}. </> : <>This is included in your membership. </>}<Link href="/account/library" className="font-semibold underline">Open it</Link></Notice></div>}
          <div className="card mt-5 p-4 shadow-card sm:p-5"><Buy variants={p.variants} type={p.type} today={Date.now()} /></div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chat ? <a href={chat} target="_blank" rel="noopener" className="btn btn-line btn-sm"><MessageCircle size={17} />Ask on WhatsApp</a> : <Link href="/support?topic=other" className="btn btn-line btn-sm"><MessageCircle size={17} />Ask a question</Link>}
            <Share url={`${APP_URL}/product/${p.slug}${invite}`} title={p.name} text={`${p.name} on ${s.storeName}`} />
            {invite && <span className="text-[.95rem] text-muted">Your invite code is in the link.</span>}
          </div>
          {p.important && <p className="mt-3 flex gap-2.5 px-1 text-muted"><TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" /><span>This plan has limits. <a href="#important" className="link">Read them before you buy</a></span></p>}
          {p.variants.some((v) => percentOff(v)) && <p className="mt-3 px-1 text-[.95rem] text-muted">Crossed-out prices are what the brand itself charges in India for the same plan. They can change.</p>}
        </div>
        <div className="min-w-0">
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[1.125rem] border border-line bg-line sm:grid-cols-3">{facts.map(([I, k, v]) => <div key={k} className="bg-surface p-3.5 sm:p-4"><dt className="flex items-center gap-1.5 text-[.95rem] text-muted"><I size={17} className="shrink-0" />{k}</dt><dd className="mt-1 font-semibold leading-snug">{v}</dd></div>)}</dl>
          {p.description && section("What you get", <Markdown text={p.description} />)}
          {p.howTo && section("How to activate", <Markdown text={p.howTo} />)}
          {p.important && <section id="important" className="mt-10 rounded-[1.125rem] bg-warn-bg p-5 sm:p-6"><h2 className="mb-3 flex items-center gap-2 text-[1.4rem] text-warn"><TriangleAlert size={22} />Read before you buy</h2><Markdown text={p.important} /></section>}
          {section("Questions", <div className="card divide-y divide-line">{qa.map(([q, a]) => <details key={q} className="px-5"><summary className="flex items-center justify-between gap-4 py-3.5 font-semibold">{q}<Plus size={19} className="turn shrink-0 text-brand" /></summary><p className="pb-4 text-muted">{a}</p></details>)}</div>)}
          <p className="mt-6 text-muted">{s.storeName} is an independent shop. {p.name} is a product of its owner, who does not run or endorse this site.</p>
        </div>
      </div>
      {reviews.length > 0 && <section id="reviews" className="mt-14"><h2 className="mb-5 text-2xl">Reviews</h2><ul className="grid gap-4 md:grid-cols-2">{reviews.map((r) => <li key={r.id} className="card p-5"><p className="flex flex-wrap items-center justify-between gap-2"><Stars n={r.rating} /><span className="flex items-center gap-1 text-good"><BadgeCheck size={17} />Bought this</span></p><p className="mt-2">{r.body}</p><p className="mt-2 text-muted">{r.name.split(" ")[0]}, {day(r.at)}</p></li>)}</ul></section>}
      {like.length > 0 && <section className="mt-16"><h2 className="mb-5 text-2xl">More plans</h2><Grid items={like} member={Boolean(member)} /></section>}
    </div>
  );
}
