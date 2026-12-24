import type { Metadata } from "next";
import Link from "@/components/Link";
import { Art } from "@/components/Art";
import { NotOpen } from "@/components/NotOpen";
import { Grid } from "@/components/ProductCard";
import { Qty } from "@/components/Qty";
import { whatsappLink } from "@/components/Shell";
import { Empty, Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { guestReferrer, readCart } from "@/lib/cart";
import { listProducts } from "@/lib/catalog";
import { ACCESS_LABEL, accessOf, arrives, percentOff, rupees } from "@/lib/format";
import { quote } from "@/lib/orders";
import { cartText, payMethods } from "@/lib/pay";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default async function Cart() {
  const [user, s] = await Promise.all([getUser(), getSettings()]);
  const q = await quote(await readCart(), user, { referrerId: user ? null : await guestReferrer() });
  const closed = q.subtotal > q.discount && !(await payMethods(user?.role)).length;
  const inCart = new Set(q.lines.map((l) => l.product.id));
  const short = s.comboPercent > 0 ? s.comboMin - inCart.size : 0;
  const more = (await listProducts({ limit: 12 })).filter((p) => !inCart.has(p.id) && p.type !== "membership" && p.variants.some((v) => v.stock !== 0)).slice(0, 4);
  return (
    <div className="wrap pt-8 lg:pt-12">
      <h1 className="mb-6 text-[clamp(1.9rem,4.4vw,2.7rem)]">Your cart</h1>
      {q.problems.length > 0 && <div className="mb-4"><Notice tone="warn">{q.problems.map((p) => <p key={p}>{p}</p>)}</Notice></div>}
      {!q.lines.length ? <Empty title="Nothing here yet" href="/shop" cta="Browse plans">Add a plan and it will wait here for 30 days.</Empty> : (
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr] lg:items-start lg:gap-8">
          <ul className="card divide-y divide-line">
            {q.lines.map((l) => (
              <li key={l.variant.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                <Art type={l.product.type} accent={l.product.accent} image={l.product.image} name={l.product.name} cat={l.cat} className="w-28 shrink-0" />
                <div className="min-w-0 flex-1 basis-40"><Link href={`/product/${l.product.slug}`} className="text-lg font-semibold leading-tight hover:underline">{l.product.name}</Link><p className="text-muted">{l.variant.name}. {ACCESS_LABEL[accessOf(l.product)]}. {arrives(l.product)}</p></div>
                <span className="ml-auto flex items-center gap-2"><Qty id={l.variant.id} qty={l.qty} max={l.max} name={l.product.name} /><span className="num w-20 text-right text-lg font-bold leading-tight">{rupees(l.unitPaise * l.qty)}{percentOff(l.variant) > 0 && <s className="block text-base font-normal text-muted">{rupees(l.variant.comparePaise! * l.qty)}</s>}</span></span>
              </li>
            ))}
          </ul>
          <div className="card grid gap-3 p-5 lg:sticky lg:top-24">
            <p className="flex items-baseline justify-between text-xl font-bold">{q.discount ? "Total" : "Subtotal"}<strong className="num text-2xl">{rupees(q.subtotal - q.discount)}</strong></p>
            {q.discount > 0 && <p className="flex justify-between gap-3 text-good"><span>{q.discountLabel}</span><span className="num">−{rupees(q.discount)}</span></p>}
            {q.saved + q.discount > 0 && <p className="rounded-xl bg-good-bg px-4 py-2.5 font-semibold text-good">You save {rupees(q.saved + q.discount)} on this order</p>}
            {short > 0 && short < s.comboMin && <p className="rounded-xl bg-tint px-4 py-2.5">Add {short} more different {short === 1 ? "plan" : "plans"} and take {s.comboPercent}% off.</p>}
            {closed ? <NotOpen chat={whatsappLink(s, cartText(q.lines))} /> : <>
              <Link href="/checkout" className="btn btn-gold !min-h-13 text-lg">Go to checkout</Link>
              <p className="text-muted">Have a discount code{user ? " or store credit" : ""}? Add it on the next page.</p></>}
          </div>
        </div>
      )}
      {q.lines.length > 0 && more.length > 0 && <section className="mt-16"><h2 className="mb-5 text-2xl">Add something else</h2><Grid items={more} /></section>}
    </div>
  );
}
