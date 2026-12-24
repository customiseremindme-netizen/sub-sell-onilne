import type { Metadata } from "next";
import { Gift, House, KeyRound, LifeBuoy, LogOut, Receipt, ShieldCheck, SquareLibrary, UserRound } from "lucide-react";
import Link from "@/components/Link";
import type { ReactNode } from "react";
import { logout } from "@/actions/auth";
import { NavLink } from "@/components/NavLink";
import { requireUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "My account", robots: { index: false } };

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const u = await requireUser();
  const s = await getSettings();
  const nav = [["/account", "Overview", House, true], ["/account/library", "My library", SquareLibrary], ["/account/orders", "Orders", Receipt], ...(s.referralEnabled ? [["/account/refer", "Refer and earn", Gift]] : []), ["/account/support", "Support", LifeBuoy], ["/account/profile", "Profile", UserRound], ["/account/security", "Security", ShieldCheck]] as [string, string, typeof House, boolean?][];
  return (
    <div className="wrap grid gap-6 pt-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-10 lg:pt-10">
      <nav aria-label="Account" className="no-print -mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:px-0">
        <ul className="flex gap-1 lg:sticky lg:top-24 lg:grid">
          {nav.map(([h, l, I, exact]) => <li key={h}><NavLink href={h} exact={exact} center className="flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 font-medium text-muted hover:bg-tint" active="bg-tint !text-ink"><I size={19} />{l}</NavLink></li>)}
          {u.role !== "customer" && <li><Link href="/admin" className="flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 font-medium text-brand hover:bg-tint"><KeyRound size={19} />Admin</Link></li>}
          <li><form action={logout}><button className="flex w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 font-medium text-muted hover:bg-tint"><LogOut size={19} />Sign out</button></form></li>
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
