import { MessageSquareText } from "lucide-react";
import Link from "@/components/Link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { resendVerification } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/ActionForm";
import { SetPassword } from "@/components/SetPassword";
import { Empty, OrderChip } from "@/components/ui";
import { db, grants, orders, products, tickets } from "@/db";
import { requireUser } from "@/lib/auth";
import { emailWorks } from "@/lib/connect";
import { day, rupees } from "@/lib/format";
import { creditBalance, expiryText } from "@/lib/orders";

export default async function Account() {
  const u = await requireUser();
  const [credit, recent, owned, wrote, mail] = await Promise.all([
    creditBalance(u.id),
    db.select().from(orders).where(eq(orders.userId, u.id)).orderBy(desc(orders.id)).limit(4),
    db.select({ g: grants, name: products.name, slug: products.slug }).from(grants).innerJoin(products, eq(products.id, grants.productId)).where(and(eq(grants.userId, u.id), inArray(grants.status, ["active"]))).orderBy(desc(grants.id)).limit(5),
    db.select({ number: tickets.number, subject: tickets.subject }).from(tickets).where(and(eq(tickets.userId, u.id), eq(tickets.status, "answered"))).orderBy(desc(tickets.updatedAt)).limit(3), emailWorks(),
  ]);
  return (
    <>
      <h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Hello, {u.name.split(" ")[0]}</h1>
      {!u.hasPassword && <div className="mt-5"><SetPassword email={u.email} /></div>}
      {wrote.map((t) => <Link key={t.number} href={`/account/support/${t.number}`} className="mt-5 flex items-center gap-3 rounded-xl bg-gold px-4 py-3 text-gold-ink"><MessageSquareText size={22} className="shrink-0" /><span>We wrote to you: {t.subject}. <strong className="underline">Read it and reply</strong></span></Link>)}
      {!u.emailVerifiedAt && mail && <div className="mt-5 rounded-xl bg-warn-bg px-4 py-3 text-warn"><p>Please confirm <strong>{u.email}</strong>. We need a working address to help you if you lose access.</p><ActionForm action={resendVerification} className="mt-2"><Submit className="font-semibold underline">Send the link again</Submit></ActionForm></div>}
      {!recent.length ? <div className="mt-6"><Empty title="Your purchases will show up here" href="/shop" cta="Browse the shop" /></div> : (
        <div className="mt-6 grid gap-5 xl:grid-cols-2">
          <section className="card p-5"><div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl">Active now</h2><Link className="link" href="/account/library">Open library</Link></div>
            {owned.length ? <ul className="grid gap-3">{owned.map(({ g, name, slug }) => <li key={g.id} className="flex items-center justify-between gap-3"><span><strong>{name}</strong><span className="block text-muted">{expiryText(g.endsAt)}</span></span>{g.endsAt && <Link href={`/product/${slug}`} className="btn btn-line btn-sm">Renew</Link>}</li>)}</ul> : <p className="text-muted">Nothing active right now.</p>}</section>
          <section className="card p-5"><div className="mb-3 flex items-baseline justify-between"><h2 className="text-xl">Recent orders</h2><Link className="link" href="/account/orders">All orders</Link></div>
            <ul className="grid gap-3">{recent.map((o) => <li key={o.id}><Link href={`/account/orders/${o.number}`} className="flex items-center justify-between gap-3 hover:underline"><span><strong className="num">{o.number}</strong><span className="block text-muted">{day(o.createdAt)}, {rupees(o.totalPaise)}</span></span><OrderChip s={o.status} /></Link></li>)}</ul></section>
        </div>
      )}
      {credit > 0 && <p className="card mt-5 p-5 text-lg">You have <strong className="num">{rupees(credit)}</strong> store credit. Use it at checkout.</p>}
    </>
  );
}
