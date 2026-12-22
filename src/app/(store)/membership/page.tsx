import type { Metadata } from "next";
import Link from "@/components/Link";
import { Buy } from "@/components/Buy";
import { Grid } from "@/components/ProductCard";
import { Empty, Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { getMembership, listProducts } from "@/lib/catalog";
import { day } from "@/lib/format";
import { Markdown } from "@/lib/markdown";
import { activeMembership } from "@/lib/orders";

export const metadata: Metadata = { title: "Membership", description: "One payment opens every product included in the membership.", alternates: { canonical: "/membership" } };

export default async function Membership() {
  const [plan, included, user] = await Promise.all([getMembership(), listProducts({ membership: true }), getUser()]);
  if (!plan) return <div className="wrap pt-10"><Empty title="Membership is not open yet" href="/shop" cta="Browse the shop">You can still buy every product on its own.</Empty></div>;
  const active = user ? await activeMembership(user.id) : null;
  return (
    <div className="wrap pt-10 lg:pt-16">
      <div className="grid gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-16">
        <div><h1 className="text-[clamp(2.2rem,5.4vw,3.6rem)]">{plan.name}</h1><p className="mt-4 max-w-xl text-[1.2rem] text-muted">{plan.tagline}</p><div className="mt-6 max-w-xl"><Markdown text={plan.description} /></div></div>
        <div>{active && <div className="mb-3"><Notice tone="good">You are a member{active.endsAt ? <> until {day(active.endsAt)}. Renewing now adds time after that date.</> : "."} <Link href="/account/library" className="font-semibold underline">Open your library</Link></Notice></div>}<div className="card p-5 shadow-card"><Buy variants={plan.variants} type={plan.type} today={Date.now()} /></div></div>
      </div>
      {included.length > 0 && <section className="mt-16"><h2 className="mb-6 text-[clamp(1.6rem,3.4vw,2.2rem)]">Included while you are a member</h2><Grid items={included} member={Boolean(active)} /></section>}
    </div>
  );
}
