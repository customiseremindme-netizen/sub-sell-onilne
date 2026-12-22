"use client";
import { Check, Copy as Icon } from "lucide-react";
import { useState } from "react";

export function Copy({ text, label }: { text: string; label?: string }) {
  const [ok, set] = useState(false);
  return (
    <button type="button" aria-label={label ? undefined : "Copy"} onClick={() => navigator.clipboard.writeText(text).then(() => { set(true); setTimeout(() => set(false), 1600); })} className="btn btn-line btn-sm">
      {ok ? <Check size={16} /> : <Icon size={16} />}{label && (ok ? "Copied" : label)}<span className="sr-only" role="status">{ok ? "Copied" : ""}</span>
    </button>
  );
}
