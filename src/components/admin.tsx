import Link from "@/components/Link";
import type { CSSProperties, ReactNode } from "react";

export const Head = ({ title, children, intro }: { title: ReactNode; children?: ReactNode; intro?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-[1.9rem]">{title}</h1>{intro && <p className="mt-1 max-w-2xl text-muted">{intro}</p>}</div>{children && <div className="flex flex-wrap gap-2">{children}</div>}</div>
);
export function Table({ head, children, empty }: { head: (string | [string, "right"])[]; children: ReactNode[]; empty: string }) {
  return (
    <div className="card overflow-x-auto"><table className="tbl tbl-stack" style={Object.fromEntries(head.map((h, i) => [`--h${i + 1}`, JSON.stringify(Array.isArray(h) ? h[0] : h)])) as CSSProperties}><thead><tr>{head.map((h, i) => <th key={i} className={Array.isArray(h) ? "!text-right" : ""}>{Array.isArray(h) ? h[0] : h}</th>)}</tr></thead>
      <tbody>{children.length ? children : <tr><td colSpan={head.length} className="!py-10 text-center text-muted">{empty}</td></tr>}</tbody></table></div>
  );
}
export const PAGE_SIZE = 40;
export function Pager({ page, more, base, q }: { page: number; more: boolean; base: string; q: Record<string, string | undefined> }) {
  const to = (p: number) => `${base}?${new URLSearchParams(Object.entries({ ...q, page: String(p) }).filter(([, v]) => v) as [string, string][])}`;
  if (page === 1 && !more) return null;
  return <nav aria-label="Pages" className="mt-4 flex items-center justify-between">{page > 1 ? <Link className="btn btn-line btn-sm" href={to(page - 1)}>Newer</Link> : <span />}<span className="text-muted">Page {page}</span>{more ? <Link className="btn btn-line btn-sm" href={to(page + 1)}>Older</Link> : <span />}</nav>;
}
export const pageOf = (v: unknown) => Math.max(1, Math.min(10000, Number(v) || 1));
export const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 100) : "");
export const likeOf = (s: string) => `%${s.trim().replace(/[\\%_]/g, "\\$&")}%`;
export const Tabs = ({ items, now }: { items: [href: string, label: string, key: string][]; now: string }) => (
  <nav aria-label="Filter" className="mb-4 flex gap-1 overflow-x-auto [scrollbar-width:none]">{items.map(([h, l, k]) => <Link key={k} href={h} aria-current={k === now ? "true" : undefined} className={`whitespace-nowrap rounded-lg px-3 py-2 font-medium ${k === now ? "bg-brand text-brand-ink" : "text-muted hover:bg-tint"}`}>{l}</Link>)}</nav>
);
