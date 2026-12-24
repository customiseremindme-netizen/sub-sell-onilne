"use client";
import type { ReactNode } from "react";

/** Writes a ready-made text into the message box of the same form. */
export function Fill({ name, text, children }: { name: string; text: string; children: ReactNode }) {
  return <button type="button" className="rounded-full border border-line px-3 py-1 font-medium hover:border-brand" onClick={(e) => { const box = e.currentTarget.form?.elements.namedItem(name); if (box instanceof HTMLTextAreaElement) { box.value = text; box.focus(); } }}>{children}</button>;
}
