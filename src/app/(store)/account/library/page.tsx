import type { Metadata } from "next";
import { Download } from "lucide-react";
import Link from "@/components/Link";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { submitReview } from "@/actions/account";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Art } from "@/components/Art";
import { Reveal } from "@/components/Reveal";
import { Chip, Empty } from "@/components/ui";
import { db, grants, productFiles, products, reviews } from "@/db";
import { requireUser } from "@/lib/auth";
import { bytes, day } from "@/lib/format";
import { activeMembership, expiryText } from "@/lib/orders";

export const metadata: Metadata = { title: "My library" };
export default async function Library() {
  const u = await requireUser("/account/library");
  const rows = await db.select({ g: grants, p: products }).from(grants).innerJoin(products, eq(products.id, grants.productId)).where(and(eq(grants.userId, u.id), inArray(grants.status, ["active", "expired"]))).orderBy(desc(grants.id)).limit(200);
  const member = await activeMembership(u.id);
  const own = rows.filter((r) => r.g.status === "active"), past = rows.filter((r) => r.g.status === "expired");
  const extra = member ? await db.select().from(products).where(and(eq(products.inMembership, true), eq(products.status, "active"), notInArray(products.id, [0, ...own.map((r) => r.p.id)]))) : [];
  const files = await db.select().from(productFiles).where(inArray(productFiles.productId, [0, ...own.map((r) => r.p.id), ...extra.map((p) => p.id)]));
  const mine = new Set((await db.select({ p: reviews.productId }).from(reviews).where(eq(reviews.userId, u.id))).map((r) => r.p));
  const reviewable = new Set(rows.map((r) => r.p.id));
  const card = (key: string, p: typeof products.$inferSelect, sub: string, g?: typeof grants.$inferSelect) => (
    <li key={key} className="card overflow-hidden sm:flex">
      <Art type={p.type} accent={p.accent} image={p.image} name="" className="h-28 w-full shrink-0 sm:h-auto sm:w-44" />
      <div className="min-w-0 flex-1 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-xl">{p.name}</h3><span className="text-muted">{sub}</span></div>
        <div className="mt-3 flex flex-wrap gap-2">
          {files.filter((f) => f.productId === p.id).map((f) => <a key={f.id} href={`/api/download/${f.id}`} className="btn btn-brand btn-sm"><Download size={17} />{f.name} <span className="font-normal opacity-80">{bytes(f.size)}</span></a>)}
          {g && p.type === "key" && <Reveal id={g.orderItemId} label="Show key" />}
          {g && p.type === "manual" && <Reveal id={g.orderItemId} label="Show details" />}
          {g?.endsAt && <Link href={`/product/${p.slug}`} className="btn btn-line btn-sm">Renew</Link>}
        </div>
        {g && reviewable.has(p.id) && !mine.has(p.id) && (
          <details className="mt-3"><summary className="link inline-block">Write a review</summary>
            <ActionForm action={submitReview} className="mt-3 grid gap-3"><input type="hidden" name="productId" value={p.id} />
              <Field name="rating" label="Rating" as="select" defaultValue="5" className="!w-auto">{["Excellent", "Good", "Okay", "Poor", "Bad"].map((t, i) => <option key={t} value={5 - i}>{5 - i} stars, {t.toLowerCase()}</option>)}</Field>
              <Field name="body" label="How has it been?" as="textarea" rows={3} maxLength={1000} /><Submit className="btn btn-gold btn-sm justify-self-start">Send review</Submit></ActionForm></details>
        )}
      </div>
    </li>
  );
  return (
    <>
      <h1 className="mb-6 text-[clamp(1.8rem,4vw,2.5rem)]">My library</h1>
      {!own.length ? <Empty title="Nothing active right now" href="/shop" cta="Browse the shop">Once you buy something, you can open it here at any time.</Empty> : <ul className="grid gap-4">{own.map(({ g, p }) => card("g" + g.id, p, g.startsAt > new Date() ? `Starts ${day(g.startsAt)}` : expiryText(g.endsAt), g))}</ul>}
      {extra.length > 0 && <section className="mt-10"><h2 className="mb-4 flex items-center gap-3 text-2xl">Included in your membership <Chip tone="good">{member!.endsAt ? `until ${day(member!.endsAt)}` : "for life"}</Chip></h2><ul className="grid gap-4">{extra.map((p) => card("m" + p.id, p, p.tagline))}</ul></section>}
      {past.length > 0 && <section className="mt-10"><h2 className="mb-3 text-2xl">Ended</h2><ul className="card divide-y divide-line">{past.map(({ g, p }) => <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-3"><span>{p.name}<span className="block text-muted">Ended {day(g.endsAt)}</span></span><Link href={`/product/${p.slug}`} className="btn btn-line btn-sm">Buy again</Link></li>)}</ul></section>}
    </>
  );
}
