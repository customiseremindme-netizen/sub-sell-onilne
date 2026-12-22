"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="grid min-h-[70dvh] place-items-center px-4 text-center"><div><h1 className="text-4xl">This page did not load</h1><p className="mt-3 text-lg text-muted">The problem is on our side. If you were paying, your order is safe: check it under your orders before you try again.</p><div className="mt-6 flex flex-wrap justify-center gap-3"><button className="btn btn-gold" onClick={reset}>Try again</button><a href="/account/orders" className="btn btn-line">My orders</a></div></div></main>;
}
