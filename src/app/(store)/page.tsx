import { ArrowRight, BadgeCheck, IndianRupee, LockKeyhole, Plus, RefreshCwOff } from "lucide-react";
import Link from "@/components/Link";
import { asc } from "drizzle-orm";
import { Art, colours, Glyph } from "@/components/Art";
import { Grid } from "@/components/ProductCard";
import { Notice, Stars } from "@/components/ui";
import { db, faqs } from "@/db";
import { getUser } from "@/lib/auth";
import { bestSellers, getMembership, listCategories, listProducts, productReviews, type Card } from "@/lib/catalog";
import { accessOf, arrives, rupees } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { activeMembership } from "@/lib/orders";
import { fillIn } from "@/lib/pages";
import { getSettings } from "@/lib/settings";

const from = (p: Card) => Math.min(...p.variants.map((v) => v.pricePaise));
const H2 = "text-[clamp(1.65rem,3.6vw,2.4rem)]";

/** What each kind of delivery asks of the buyer, in their words. Only kinds the shop sells today are shown. */
const WAYS = {
  number: ["On your mobile number", "Your mobile number", "Sign in to the app with that number and the plan is there."],
  email: ["On your own email", "The email of your account", "Your own account is upgraded. Your lists and settings stay as they are."],
  link: ["With a link", "Nothing", "Open the link from your order while signed in to your own account, and accept the plan."],
  code: ["With a code", "Nothing", "Copy the code from your order and enter it in the app or on its website."],
  file: ["As a download", "Nothing", "Download the files from your account, as often as you like."],
  membership: ["In your account here", "Nothing", "Everything included opens in your library."],
} as const;

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const [s, user, plan, all, best, cats, reviews, questions, q] = await Promise.all([
    getSettings(), getUser(), getMembership(), listProducts(), bestSellers(), listCategories(), productReviews(undefined, 3), db.select().from(faqs).orderBy(asc(faqs.sort), asc(faqs.id)).limit(6), searchParams,
  ]);
  const member = user ? Boolean(await activeMembership(user.id)) : false;
  const goods = all.filter((p) => p.type !== "membership");
  const sold = best.map((id) => goods.find((p) => p.id === id)).filter((p) => p !== undefined);
  const top = [...sold, ...goods.filter((p) => !best.includes(p.id))].slice(0, 8);
  const wallet = goods.filter((p) => !p.image && p.variants.some((v) => v.stock !== 0)).filter((p, i, a) => a.findIndex((x) => x.cat === p.cat && x.accent === p.accent) === i).slice(0, 4);
  const ways = (Object.keys(WAYS) as (keyof typeof WAYS)[]).map((k) => [k, goods.filter((p) => accessOf(p) === k)] as const).filter(([, l]) => l.length).slice(0, 4);
  const rows = goods.length > 12 ? cats.filter((c) => goods.filter((p) => p.cat === c.slug).length >= 4).slice(0, 2) : [];
  const cheapest = goods.length ? Math.min(...goods.map(from).filter(Boolean)) : 0;
  const included = plan ? goods.filter((p) => p.inMembership) : [];
  return (
    <>
      {q.deleted && <div className="wrap pt-6"><Notice tone="good">Your account has been deleted.</Notice></div>}
      <section className="wrap grid items-center gap-10 overflow-x-clip pb-14 pt-9 lg:grid-cols-[1.15fr_1fr] lg:gap-16 lg:pb-20 lg:pt-16">
        <div>
          <h1 className="text-[clamp(2.5rem,6.4vw,4.75rem)] !leading-[.98] [font-stretch:118%]">{s.heroTitle}</h1>
          <p className="mt-5 max-w-[35rem] text-[1.2rem] leading-relaxed text-muted">{s.heroText}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/shop" className="btn btn-gold !min-h-13 px-6 text-lg">Browse plans{Number.isFinite(cheapest) && cheapest > 0 && ` from ${rupees(cheapest)}`}<ArrowRight size={20} /></Link>
            {ways.length > 0 && <Link href="#how" className="btn btn-line !min-h-13 px-6 text-lg">How it works</Link>}
          </div>
        </div>
        {wallet.length > 1 && (
          <ul className="wallet mx-auto w-full max-w-[25rem] pt-3" aria-label="A few plans from the shop">
            {wallet.map((p, i) => {
              const [bg, fg] = colours(p.accent), last = i === wallet.length - 1, size = Math.min(11.5, 60 / (0.56 * p.name.length));
              return <li key={p.id} style={{ "--i": i } as React.CSSProperties}><Link href={`/product/${p.slug}`} style={{ background: bg, color: fg }}>
                <Glyph type={p.type} cat={p.cat} className="face-glyph" />
                <span className="relative flex items-start justify-between gap-3"><span className="whitespace-nowrap font-[750] leading-[1.02] tracking-[-.015em]" style={{ fontSize: `${size.toFixed(1)}cqw` }}>{p.name}</span><span className="num whitespace-nowrap pt-[.15em] text-xl font-bold">{p.variants.length > 1 && <span className="text-base font-medium">from </span>}{rupees(from(p))}</span></span>
                {last && <span className="absolute bottom-[1.15rem] left-[1.35rem] font-semibold">{WAYS[accessOf(p)][0]}</span>}
              </Link></li>;
            })}
          </ul>
        )}
      </section>

      <section aria-label="What you can count on" className="border-y border-line bg-surface">
        <ul className="wrap grid gap-x-8 gap-y-3 py-5 sm:grid-cols-2 lg:grid-cols-4">
          {([[LockKeyhole, "We never ask for a password"], [RefreshCwOff, "No auto-renewal from us"], [IndianRupee, "Prices in rupees, nothing added"], [BadgeCheck, "Not delivered? Full refund"]] as const).map(([I, t]) => <li key={t} className="flex items-center gap-2.5 font-semibold"><I size={20} className="shrink-0 text-brand" />{t}</li>)}
        </ul>
      </section>

      {cats.length > 1 && (
        <section className="wrap mt-12" aria-label="Categories">
          <ul className="-mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            {cats.map((c) => <li key={c.slug}><Link href={c.slug === "memberships" ? "/membership" : `/shop?category=${c.slug}`} className="flex items-center gap-2.5 whitespace-nowrap rounded-full border border-line bg-surface py-2 pl-3 pr-4 text-lg font-semibold transition-colors hover:border-brand"><Glyph type="manual" cat={c.slug} className="size-5 text-brand" />{c.name}<span className="num font-medium text-muted">{c.n}</span></Link></li>)}
          </ul>
        </section>
      )}

      {top.length > 0 && (
        <section className="wrap mt-10">
          <div className="mb-6 flex items-end justify-between gap-4"><h2 className={H2}>{sold.length >= 4 ? "Bought most this month" : "Start with these"}</h2><Link href="/shop" className="link whitespace-nowrap">See all {goods.length}</Link></div>
          <Grid items={top} member={member} />
        </section>
      )}

      {ways.length > 0 && (
        <section id="how" className="wrap mt-20">
          <h2 className={H2}>How a plan reaches you</h2>
          <p className="mt-3 max-w-2xl text-lg text-muted">Every plan says which of these it uses, before you pay. None of them needs your password, and you never share an account with a stranger.</p>
          <ul className={`mt-7 grid gap-4 sm:grid-cols-2 ${ways.length === 3 ? "lg:grid-cols-3" : ways.length > 3 ? "lg:grid-cols-4" : ""}`}>
            {ways.map(([k, list]) => (
              <li key={k} className="card flex flex-col p-5">
                <h3 className="text-xl">{WAYS[k][0]}</h3>
                <p className="mt-2 text-muted">{WAYS[k][2]}</p>
                <dl className="mt-auto grid gap-1 pt-5"><div className="flex justify-between gap-3 border-t border-line pt-3"><dt className="text-muted">You give us</dt><dd className="text-right font-semibold">{WAYS[k][1] !== "Nothing" ? WAYS[k][1] : list.every((p) => !p.asks) ? "Nothing" : "Sometimes a number"}</dd></div><div className="flex justify-between gap-3"><dt className="text-muted">Arrives</dt><dd className="text-right font-semibold">{arrives(list[0]!)}</dd></div></dl>
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.comboPercent > 0 && (
        <section className="wrap mt-16"><Link href="/shop" className="flex flex-wrap items-center justify-between gap-5 rounded-[1.4rem] bg-gold px-6 py-7 text-gold-ink sm:px-9"><span><strong className="block text-[clamp(1.5rem,3.4vw,2.2rem)] leading-tight">Pick any {s.comboMin}, take {s.comboPercent}% off</strong><span className="mt-1 block text-lg">Put {s.comboMin} different plans in your cart and the price drops by itself. No code needed.</span></span><span className="btn bg-gold-ink text-gold">Build your combo<ArrowRight size={19} /></span></Link></section>
      )}

      {rows.map((c) => (
        <section key={c.slug} className="wrap mt-16"><div className="mb-6 flex items-end justify-between gap-4"><h2 className={H2}>{c.name}</h2><Link href={`/shop?category=${c.slug}`} className="link whitespace-nowrap">See all {c.n}</Link></div><Grid items={goods.filter((p) => p.cat === c.slug).slice(0, 4)} member={member} /></section>
      ))}

      {plan && included.length > 0 && (
        <section className="wrap mt-20 grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
          <div>
            <h2 className={H2}>One membership, {included.length} products included</h2>
            <p className="mt-3 text-muted">Everything on this list stays open while your membership is active, and new additions are included too.</p>
            <Link href="/membership" className="btn btn-gold mt-6">Compare membership plans</Link>
          </div>
          <ul className="card divide-y divide-line">
            {included.slice(0, 6).map((p) => <li key={p.id}><Link href={`/product/${p.slug}`} className="flex items-center gap-4 px-4 py-3 hover:bg-tint"><Art type={p.type} accent={p.accent} image={p.image} name={p.name} cat={p.cat} className="w-20 shrink-0" /><span className="min-w-0"><strong className="block">{p.name}</strong><span className="line-clamp-1 text-muted">{p.tagline}</span></span></Link></li>)}
          </ul>
        </section>
      )}

      {reviews.length > 0 && (
        <section className="wrap mt-20"><h2 className={`mb-6 ${H2}`}>From people who bought</h2>
          <ul className="grid gap-4 md:grid-cols-3">{reviews.map((r) => <li key={r.id} className="card p-5"><Stars n={r.rating} /><p className="mt-2">{r.body}</p><p className="mt-3 text-muted">{r.name.split(" ")[0]}, on <Link className="link" href={`/product/${r.slug}`}>{r.product}</Link></p></li>)}</ul>
        </section>
      )}

      <section className="mt-20 border-y border-line bg-surface py-14">
        <div className="wrap grid gap-8 lg:grid-cols-[1fr_1.6fr] lg:gap-14">
          <div><h2 className={H2}>If something goes wrong</h2><p className="mt-3 text-muted">These are the exact promises in our <Link className="link" href="/legal/refunds">refund policy</Link>. No “as per company rules”.</p></div>
          <dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {[["Within 48 hours", "Still not delivered? Choose a full refund, or keep waiting. It is up to you."], [`${s.refundWindowDays} working days`, "To tell us a plan does not work or is not what we described. We replace it or refund you."], ["Warranty days", "Shown on every plan before you pay. If it stops working in that time, we put it right."], [`${s.refundProcessDays} working days`, "To send an approved refund back to the way you paid."]].map(([t, d]) => <div key={t}><dt className="text-[1.35rem] font-bold leading-tight text-brand">{t}</dt><dd className="mt-1 text-muted">{d}</dd></div>)}
          </dl>
        </div>
      </section>

      {questions.length > 0 && (
        <section className="wrap mt-20 grid gap-8 lg:grid-cols-[1fr_1.7fr] lg:gap-14">
          <div><h2 className={H2}>Before you buy</h2><p className="mt-3 text-muted">Something else on your mind? <Link className="link" href="/support">Write to us</Link> and a person will reply.</p></div>
          <div className="card divide-y divide-line">{questions.map((f) => <details key={f.id} className="px-5"><summary className="flex items-center justify-between gap-4 py-4 text-lg font-semibold">{f.question}<Plus size={20} className="turn shrink-0 text-brand" /></summary><div className="pb-4 text-muted"><Markdown text={fillIn(f.answer, s)} /></div></details>)}</div>
        </section>
      )}

      {(s.referralEnabled || s.community) && (
        <section className="wrap mt-20 grid gap-4 md:grid-flow-col md:auto-cols-fr">
          {s.referralEnabled && <div className="card flex flex-col items-start gap-3 p-6 sm:p-8"><h2 className="text-2xl">Give {s.referralDiscountPercent}%, get {rupees(s.referralRewardPaise)}</h2><p className="text-muted">Your friend saves on their first order. When they spend {rupees(s.referralMinOrderPaise)} or more, you get {rupees(s.referralRewardPaise)} of store credit.</p><Link href="/account/refer" className="btn btn-line mt-auto">Get your link</Link></div>}
          {s.community && <div className="card flex flex-col items-start gap-3 p-6 sm:p-8"><h2 className="text-2xl">New plans, first</h2><p className="text-muted">Join our WhatsApp group for new plans and price drops. No other messages.</p><a href={s.community} target="_blank" rel="noopener" className="btn btn-line mt-auto">Join on WhatsApp</a></div>}
        </section>
      )}
    </>
  );
}
