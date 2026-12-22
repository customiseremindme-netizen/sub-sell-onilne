import Link from "@/components/Link";
export default function NotFound() {
  return <main className="grid min-h-[70dvh] place-items-center px-4 text-center"><div><h1 className="text-4xl">We could not find that page</h1><p className="mt-3 text-lg text-muted">It may have moved, or the product is no longer sold.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><Link href="/shop" className="btn btn-gold">Browse the shop</Link><Link href="/" className="btn btn-line">Go to the home page</Link></div></div></main>;
}
