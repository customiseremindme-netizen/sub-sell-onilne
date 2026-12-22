"use client";
import { ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

/** The whole admin menu behind one button on small screens. It names the current section and closes after each visit. */
export function AdminMenu({ items, children }: { items: [href: string, label: string][]; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const here = [...items].reverse().find(([h]) => (h === "/admin" ? path === h : path.startsWith(h)))?.[1] ?? "Menu";
  return (
    <div className="px-3 pb-3 lg:contents" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)} className="flex min-h-11 w-full items-center justify-between rounded-lg bg-tint px-3.5 font-semibold lg:hidden"><span><span className="sr-only">Menu, now on </span>{here}</span><ChevronDown size={20} className={`transition-transform ${open ? "rotate-180" : ""}`} /></button>
      <div id="admin-menu" className={`${open ? "" : "max-lg:hidden"} max-lg:mt-2 lg:contents`}>{children}</div>
    </div>
  );
}
