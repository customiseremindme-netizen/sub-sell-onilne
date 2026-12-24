"use client";
import { ExternalLink, Eye } from "lucide-react";
import { useState, useTransition } from "react";
import { revealItem } from "@/actions/account";
import { Copy } from "./Copy";

export function Reveal({ id, label }: { id: number; label: string }) {
  const [busy, go] = useTransition();
  const [r, set] = useState<Awaited<ReturnType<typeof revealItem>> | null>(null);
  if (!r) return <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => go(async () => set(await revealItem(id)))}><Eye size={17} />{busy ? "Opening…" : label}</button>;
  if (r.error) return <p className="text-bad">{r.error}</p>;
  if (r.keys) return <ul className="pop grid gap-2">{r.keys.map((k) => <li key={k} className="flex flex-wrap items-center gap-2 rounded-lg bg-tint px-3 py-2"><code className="min-w-0 flex-1 break-all text-[1.05rem] font-semibold">{k}</code><Copy text={k} label="Copy" /></li>)}</ul>;
  return <Note text={r.note || "No extra details. Everything is already active."} />;
}

/** A link or a code on its own line gets a button, because that is what people came for. */
const Note = ({ text }: { text: string }) => (
  <div className="pop grid gap-2 rounded-lg bg-tint px-4 py-3">{text.split("\n").filter((l) => l.trim()).map((l, i) => {
    const one = l.trim();
    if (/^https:\/\/\S+$/.test(one)) return <p key={i} className="flex flex-wrap items-center gap-2"><a href={one} target="_blank" rel="noopener noreferrer" className="btn btn-gold btn-sm">Open the link<ExternalLink size={16} /></a><Copy text={one} label="Copy the link" /></p>;
    if (/^(?=.*[\dA-Z])\S{6,}$/.test(one)) return <p key={i} className="flex flex-wrap items-center gap-2"><code className="min-w-0 break-all text-[1.05rem] font-semibold">{one}</code><Copy text={one} label="Copy" /></p>;
    return <p key={i} className="break-words">{l.split(/(https:\/\/\S+)/).map((x, j) => (j % 2 ? <a key={j} href={x} target="_blank" rel="noopener noreferrer" className="link">{x}</a> : x))}</p>;
  })}</div>
);
