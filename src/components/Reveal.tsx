"use client";
import { Eye } from "lucide-react";
import { useState, useTransition } from "react";
import { revealItem } from "@/actions/account";
import { Copy } from "./Copy";

export function Reveal({ id, label }: { id: number; label: string }) {
  const [busy, go] = useTransition();
  const [r, set] = useState<Awaited<ReturnType<typeof revealItem>> | null>(null);
  if (!r) return <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => go(async () => set(await revealItem(id)))}><Eye size={17} />{busy ? "Opening…" : label}</button>;
  if (r.error) return <p className="text-bad">{r.error}</p>;
  if (r.keys) return <ul className="pop grid gap-2">{r.keys.map((k) => <li key={k} className="flex flex-wrap items-center gap-2 rounded-lg bg-tint px-3 py-2"><code className="min-w-0 flex-1 break-all text-[1.05rem] font-semibold">{k}</code><Copy text={k} label="Copy" /></li>)}</ul>;
  return <div className="pop whitespace-pre-wrap break-words rounded-lg bg-tint px-4 py-3">{r.note || "No extra details. Everything is already active."}</div>;
}
