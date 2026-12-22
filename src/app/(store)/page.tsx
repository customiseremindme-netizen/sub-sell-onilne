import { ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { asc } from "drizzle-orm";
import { Art } from "@/components/Art";
import { Buy } from "@/components/Buy";
import { Markdown } from "@/lib/markdown";
import { Grid } from "@/components/ProductCard";
import { Notice, Stars } from "@/components/ui";
import { db, faqs } from "@/db";
import { getUser } from "@/lib/auth";
import { getMembership, listCategories, listProducts, productReviews } from "@/lib/catalog";
import { activeMembership } from "@/lib/orders";
import { getSettings } from "@/lib/settings";
import { fillIn } from "@/lib/pages";

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const [s, user, plan, featured, cats, reviews, questions, q] = await Promise.all([
    getSettings(), getUser(), getMembership(), listProducts({ limit: 9 }), listCategories(), productReviews(undefined, 3), db.select().from(faqs).orderBy(asc(faqs.sort), asc(faqs.id)).limit(6), searchParams,
  ]);
  const member = user ? Boolean(await activeMembership(user.id)) : false;
  const included = plan ? await listProducts({ membership: true }) : [];
  return (
    <>
      {q.deleted && <div className="wrap pt-6"><Notice tone="good">Your account has been deleted.</Notice></div>}
      <section className="wrap grid items-center gap-10 pb-16 pt-10 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pb-24 lg:pt-20">
        <div>
          <h1 className="text-[clamp(2.4rem,6.2vw,4.4rem)] !leading-[1.02]">Pay, open, start using it.</h1>
          <p className="mt-5 max-w-[34rem] text-[1.2rem] leading-relaxed text-muted">Templates, software keys and subscriptions that land in your account as soon as your payment clears. No waiting for a reply, no surprise renewals.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/shop" className="btn btn-brand !min-h-12 px-6 text-lg">Browse the shop<ArrowRight size={20} /></Link>
            {plan && <Link href="/membership" className="btn btn-line !min-h-12 px-6 text-lg">See what members get</Link>}
          </div>
        </div>
        {plan ? (
          <div className="pass issue mx-auto w-full max-w-md shadow-card">
            <Art type={plan.type} accent={plan.accent} image={plan.image} name={plan.name} className="aspect-[5/2] w-full" />
            <div className="px-5 pb-4 pt-4"><h2 className="text-2xl">{plan.name}</h2><p className="mt-1 text-muted">{plan.tagline}</p></div>
            <div className="tear" />
            <div className="p-5"><Buy variants={plan.variants} type={plan.type} today={Date.now()} compact /></div>
          </div>
        ) : featured[0] && <div className="hidden lg:block"><Grid items={featured.slice(0, 1)} /></div>}
      </section>

      {featured.length > 0 && (
        <section className="wrap">
          <div className="mb-6 flex items-end justify-between gap-4"><h2 className="text-[clamp(1.6rem,3.4vw,2.2rem)]">Popular right now</h2><Link href="/shop" className="link whitespace-nowrap">See everything</Link></div>
          <Grid items={featured.filter((p) => p.id !== plan?.id).slice(0, 8)} member={member} />
        </section>
      )}

      {cats.length > 1 && (
        <section className="wrap mt-16">
          <h2 className="mb-5 text-[clamp(1.6rem,3.4vw,2.2rem)]">Shop by what you need</h2>
          <ul className={`grid gap-3 sm:grid-cols-2 ${cats.length % 4 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
            {cats.map((c) => <li key={c.slug}><Link href={`/shop?category=${c.slug}`} className="card flex h-full items-start justify-between gap-3 p-5 transition-colors hover:border-brand"><span><strong className="text-lg">{c.name}</strong><span className="mt-1 block text-muted">{c.description}</span></span><ArrowRight size={20} className="mt-1 shrink-0 text-brand" /></Link></li>)}
          </ul>
        </section>
      )}

      <section className="mt-20 bg-[#2a0f49] py-16 text-white">
        <div className="wrap">
          <h2 className="text-[clamp(1.6rem,3.4vw,2.2rem)]">What happens after you pay</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3">
            {[["Payment is confirmed", "We check it with the payment provider before anything is released, so nobody can fake a receipt."],
              ["It appears in your account", "Downloads and keys show up at once. Activations by our team show their progress and email you when done."],
              ["We remind you before it ends", "One week and one day before. If you do nothing it simply stops, because we never store your card or charge you again."]].map(([t, d], i) => (
              <li key={t} className="border-t-2 border-[#ffb71b] pt-4"><span className="num text-lg font-bold text-[#ffb71b]">{i + 1}</span><h3 className="mt-1 text-xl">{t}</h3><p className="mt-2 text-[#d9c9ec]">{d}</p></li>
            ))}
          </ol>
        </div>
      </section>

      {plan && included.length > 0 && (
        <section className="wrap mt-20 grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
          <div>
            <h2 className="text-[clamp(1.6rem,3.4vw,2.2rem)]">One membership, {included.length} products included</h2>
            <p className="mt-3 text-muted">Everything on this list stays open while your membership is active, and new additions are included too.</p>
            <Link href="/membership" className="btn btn-gold mt-6">Compare membership plans</Link>
          </div>
          <ul className="card divide-y divide-line">
            {included.slice(0, 6).map((p) => <li key={p.id}><Link href={`/product/${p.slug}`} className="flex items-center gap-4 px-4 py-3 hover:bg-tint"><Art type={p.type} accent={p.accent} image={p.image} name="" className="h-12 w-20 shrink-0 rounded-lg" /><span className="min-w-0"><strong className="block">{p.name}</strong><span className="line-clamp-1 text-muted">{p.tagline}</span></span></Link></li>)}
          </ul>
        </section>
      )}

      {reviews.length > 0 && (
        <section className="wrap mt-20"><h2 className="mb-6 text-[clamp(1.6rem,3.4vw,2.2rem)]">From people who bought</h2>
          <ul className="grid gap-4 md:grid-cols-3">{reviews.map((r) => <li key={r.id} className="card p-5"><Stars n={r.rating} /><p className="mt-2">{r.body}</p><p className="mt-3 text-muted">{r.name.split(" ")[0]}, on <Link className="link" href={`/product/${r.slug}`}>{r.product}</Link></p></li>)}</ul>
        </section>
      )}

      {questions.length > 0 && (
        <section className="wrap mt-20 grid gap-8 lg:grid-cols-[1fr_1.7fr] lg:gap-14">
          <div><h2 className="text-[clamp(1.6rem,3.4vw,2.2rem)]">Before you buy</h2><p className="mt-3 text-muted">Something else on your mind? <Link className="link" href="/support">Write to us</Link> and a person will reply.</p></div>
          <div className="card divide-y divide-line">{questions.map((f) => <details key={f.id} className="px-5"><summary className="flex items-center justify-between gap-4 py-4 text-lg font-semibold">{f.question}<Plus size={20} className="turn shrink-0 text-brand" /></summary><div className="pb-4 text-muted"><Markdown text={fillIn(f.answer, s)} /></div></details>)}</div>
        </section>
      )}
    </>
  );
}
