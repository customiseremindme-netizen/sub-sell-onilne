"use client";
import { Check, Share2 } from "lucide-react";
import { useState } from "react";

/** Opens the phone's own share sheet, or copies the link where there is none. */
export function Share({ url, title, text, label = "Share", className = "btn btn-line btn-sm" }: { url: string; title: string; text?: string; label?: string; className?: string }) {
  const [ok, set] = useState(false);
  const go = async () => {
    if (navigator.share) return void (await navigator.share({ title, text, url }).catch(() => null)); // closing the sheet is not an error
    await navigator.clipboard.writeText(url).then(() => { set(true); setTimeout(() => set(false), 2000); }).catch(() => null);
  };
  return <button type="button" onClick={go} className={className}>{ok ? <Check size={17} /> : <Share2 size={17} />}{ok ? "Link copied" : label}<span className="sr-only" role="status">{ok ? "Link copied" : ""}</span></button>;
}
