"use client";
import Link from "@/components/Link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Link that knows when it is the current page. `exact` stops a parent section matching its children. */
export function NavLink({ href, exact, className = "", active = "", children }: { href: string; exact?: boolean; className?: string; active?: string; children: ReactNode }) {
  const path = usePathname();
  const on = exact ? path === href : path === href || path.startsWith(href + "/");
  return <Link href={href} aria-current={on ? "page" : undefined} className={`${className} ${on ? active : ""}`}>{children}</Link>;
}
