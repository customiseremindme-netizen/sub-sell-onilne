import type { Metadata } from "next";
import Link from "next/link";
import { Art } from "@/components/Art";
import { Qty } from "@/components/Qty";
import { Empty, Notice } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { DELIVERY_LABEL, rupees } from "@/lib/format";
import { quote } from "@/lib/orders";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default async function Cart() {
  const q = await quote(await readCart(), await getUser());
  return (
    <div className="wrap max-w-4xl pt-8 lg:pt-12">
      <h1 className="mb-6 text-[clamp(1.9rem,4.4vw,2.7rem)]">Your cart</h1>
      {q.problems.length > 0 && <div className="mb-4"><Notice tone="warn">{q.problems.map((p) => <p key={p}>{p}</p>)}</Notice></div>}
      {!q.lines.length ? <Empty title="Nothing here yet" href="/shop" cta="Browse the shop">Add a product and it will wait here for 30 days.</Empty> : (
        <>
          <ul className="card divide-y divide-line">
            {q.lines.map((l) => (
              <li key={l.variant.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
                <Art type={l.product.type} accent={l.product.accent} image={l.product.image} name="" className="h-14 w-24 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1 basis-40"><Link href={`/product/${l.product.slug}`} className="font-semibold hover:underline">{l.product.name}</Link><p className="text-muted">{l.variant.name}. {DELIVERY_LABEL[l.product.type]}</p></div>
                <Qty id={l.variant.id} qty={l.qty} max={l.max} name={l.product.name} />
                <span className="num ml-auto w-24 text-right text-lg font-bold">{rupees(l.unitPaise * l.qty)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xl">Subtotal <strong className="num">{rupees(q.subtotal)}</strong><span className="block text-base text-muted">Codes and store credit are added at checkout.</span></p>
            <Link href="/checkout" className="btn btn-gold !min-h-12 w-full px-8 text-lg sm:w-auto">Go to checkout</Link>
          </div>
        </>
      )}
    </div>
  );
}
