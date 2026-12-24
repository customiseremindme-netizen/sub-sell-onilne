"use client";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** Link that knows when it is the current page. `exact` stops a parent section matching its children. `center` brings it into view in a menu that scrolls sideways. */
export function NavLink({ href, exact, center, className = "", active = "", children }: { href: string; exact?: boolean; center?: boolean; className?: string; active?: string; children: ReactNode }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + "/");
  const me = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const row = me.current?.closest("nav");
    if (!center || !on || !row) return;
    const a = me.current!.getBoundingClientRect(), b = row.getBoundingClientRect();
    row.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [center, on]);
  return <Link ref={me} href={href} aria-current={on ? "page" : undefined} className={`${className} ${on ? active : ""}`}>{children}</Link>;
}
