"use client";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Suggestion } from "@/lib/catalog";
import { rupees } from "@/lib/format";
import { find } from "@/lib/search";
import { colours, Glyph } from "./Art";
import Link from "./Link";

let loaded: Promise<Suggestion[]> | null = null;
const load = () => (loaded ??= fetch("/api/search").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).catch(() => { loaded = null; return []; }));

/** A search field that suggests plans while you type. It is a plain form, so it also works before the page has loaded fully. */
export function SearchBox({ inline, onGo, className = "", inputClass = "" }: { inline?: boolean; onGo?: () => void; className?: string; inputClass?: string }) {
  const router = useRouter(), id = useId(), path = usePathname(), params = useSearchParams();
  const now = (path === "/shop" && params.get("q")) || "";
  const box = useRef<HTMLFormElement>(null), input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(now), [plans, setPlans] = useState<Suggestion[]>([]), [open, setOpen] = useState(false);
  const hits = useMemo(() => (text.trim() ? find(text, plans).hits : plans).slice(0, inline ? 8 : 6), [text, plans, inline]);
  const wake = () => { setOpen(true); void load().then(setPlans); };
  useEffect(() => { setText(now); setOpen(Boolean(inline)); }, [now, path, inline]);
  useEffect(() => { if (inline) wake(); }, [inline]);
  useEffect(() => {
    if (inline || !open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [inline, open]);
  const done = () => { setOpen(false); onGo?.(); };
  const links = () => [...(box.current?.querySelectorAll<HTMLElement>("[data-hit]") ?? [])];
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open && !inline) { e.preventDefault(); setOpen(false); input.current?.focus(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = links(), at = all.indexOf(document.activeElement as HTMLElement);
    if (!all.length) return;
    e.preventDefault();
    if (e.key === "ArrowDown") all[Math.min(at + 1, all.length - 1)]!.focus();
    else if (at > 0) all[at - 1]!.focus();
    else input.current?.focus();
  };
  const show = open && plans.length > 0;
  return (
    <form ref={box} action="/shop" role="search" className={`relative ${className}`} onKeyDown={keys}
      onSubmit={(e) => {
        e.preventDefault();
        router.push(text.trim() ? `/shop?q=${encodeURIComponent(text.trim())}` : "/shop");
        input.current?.blur();
        done();
      }}>
      <Search size={18} className="pointer-events-none absolute left-3.5 top-[1.45rem] -translate-y-1/2 text-muted" />
      <input ref={input} name="q" type="search" value={text} onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={wake} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" autoFocus={inline}
        aria-label="Search plans" aria-expanded={show} aria-controls={show ? id : undefined} placeholder="Search a plan or app" className={`field !pl-10 ${inputClass}`} />
      <span role="status" className="sr-only">{show && text.trim() ? (hits.length ? `${hits.length} ${hits.length === 1 ? "plan" : "plans"} found` : "Nothing found") : ""}</span>
      {show && (
        <div id={id} className={inline ? "mt-3" : "card pop absolute inset-x-0 top-full z-50 mt-2 p-2 shadow-card"}>
          {text.trim() && !hits.length && <p className="px-2.5 pb-2 pt-1.5 font-semibold wrap-anywhere">We do not sell “{text.trim().slice(0, 40)}” yet</p>}
          <p className="px-2.5 pb-1 pt-1.5 text-[.95rem] text-muted">{hits.length && text.trim() ? "Plans" : "Popular plans"}</p>
          <ul>{(hits.length ? hits : plans.slice(0, 3)).map((p) => {
            const [bg, fg] = colours(p.accent);
            return (
              <li key={p.slug}><Link data-hit href={`/product/${p.slug}`} onClick={done} className="flex items-center gap-3 rounded-xl px-2.5 py-2 hover:bg-tint focus-visible:bg-tint">
                <span className="grid h-9 w-14 shrink-0 place-items-center rounded-lg" style={{ background: bg, color: fg }}><Glyph type={p.type} cat={p.cat} className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold leading-tight">{p.name}</span>{p.category && <span className="block truncate text-[.95rem] leading-tight text-muted">{p.category}</span>}</span>
                <span className="num shrink-0 font-semibold">{p.many && <span className="font-normal text-muted">from </span>}{p.from ? rupees(p.from) : "Free"}</span>
              </Link></li>
            );
          })}</ul>
          {text.trim() && hits.length > 0 && <button data-hit className="link mt-1 w-full rounded-xl px-2.5 py-2 text-left hover:bg-tint">See all results</button>}
        </div>
      )}
    </form>
  );
}

/** On phones the search opens over the page, so that the keyboard does not cover the suggestions. */
export function SearchButton({ className }: { className: string }) {
  const dialog = useRef<HTMLDialogElement>(null), path = usePathname();
  const [on, setOn] = useState(false);
  const close = () => dialog.current?.close();
  useEffect(() => { dialog.current?.close(); }, [path]);
  return (
    <>
      <a href="/shop#search" aria-label="Search" className={className} onClick={(e) => { e.preventDefault(); setOn(true); dialog.current?.showModal(); }}><Search size={20} /></a>
      <dialog ref={dialog} aria-label="Search plans" onClose={() => setOn(false)} onClick={(e) => e.target === dialog.current && close()} className="sheet m-0 max-h-dvh w-full max-w-none overflow-y-auto border-b border-line bg-page p-3 text-ink">
        {on && <div className="flex items-start gap-1.5"><SearchBox inline onGo={close} className="min-w-0 flex-1" /><button type="button" onClick={close} aria-label="Close search" className="grid size-11.5 shrink-0 place-items-center rounded-xl hover:bg-tint"><X size={22} /></button></div>}
      </dialog>
    </>
  );
}

/** Sorting applies as soon as it is chosen. */
export function SortSelect({ sort = "", q, category }: { sort?: string; q?: string; category?: string }) {
  const router = useRouter();
  const go = (v: string) => { const u = new URLSearchParams(Object.entries({ q, category, sort: v }).filter((x): x is [string, string] => Boolean(x[1]))).toString(); router.replace(u ? `/shop?${u}` : "/shop", { scroll: false }); };
  return (
    <label className="flex shrink-0 items-center gap-2"><span className="text-muted max-sm:sr-only">Sort by</span>
      <select value={sort} onChange={(e) => go(e.target.value)} className="field !w-auto"><option value="">{q ? "Best match" : "Our order"}</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option><option value="name">Name</option></select></label>
  );
}
