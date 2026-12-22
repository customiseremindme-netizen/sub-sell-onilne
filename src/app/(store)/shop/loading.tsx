export default function Loading() {
  return <div className="wrap pt-12" aria-busy="true" aria-label="Loading"><div className="skeleton h-11 w-48" /><div className="skeleton mt-6 h-12 w-full" /><div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="skeleton h-80" />)}</div></div>;
}
