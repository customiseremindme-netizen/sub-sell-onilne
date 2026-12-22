import { Headset, House, LayoutGrid, Search, ShoppingBag, UserRound } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { getUser } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { listCategories } from "@/lib/catalog";
import { getSettings } from "@/lib/settings";
import { Logo } from "./Logo";
import { NavLink } from "./NavLink";
import { ThemeToggle } from "./ThemeToggle";


export async function Shell({ children }: { children: ReactNode }) {
  const [s, user, cart, cats] = await Promise.all([getSettings(), getUser(), readCart(), listCategories()]);
  const item = "rounded-lg px-3 py-2 font-medium hover:bg-tint";
  const n = cart.reduce((a, [, q]) => a + q, 0);
  const badge = n > 0 && <span className="num absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[.8rem] font-bold leading-5 text-gold-ink">{n}</span>;
  return (
    <div className="flex min-h-dvh flex-col pb-[4.25rem] md:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-gold-ink">Skip to content</a>
      {s.announcement && <p className="no-print bg-[#4b1d7a] px-4 py-2 text-center font-medium text-white">{s.announcement}</p>}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
        <div className="wrap flex h-16 items-center gap-3">
          <Logo name={s.storeName} />
          <nav aria-label="Main" className="ml-5 hidden items-center gap-1 md:flex">
            <NavLink href="/shop" className={item} active="bg-tint">Shop</NavLink>
            {cats.filter((c) => c.slug !== "memberships").slice(0, 2).map((c) => <Link key={c.slug} href={`/shop?category=${c.slug}`} className={`${item} hidden xl:block`}>{c.name}</Link>)}
            <NavLink href="/membership" className={item} active="bg-tint">Membership</NavLink>
            <NavLink href="/help" className={item} active="bg-tint">Help</NavLink>
          </nav>
          <form action="/shop" role="search" className="relative ml-auto hidden w-64 lg:block">
            <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" type="search" aria-label="Search products" placeholder="Search products" className="field !min-h-10 !py-1 !pl-10" />
          </form>
          <div className="ml-auto flex items-center lg:ml-0">
            <Link href="/shop#search" aria-label="Search" className="grid size-11 place-items-center rounded-xl hover:bg-tint lg:hidden"><Search size={20} /></Link>
            <ThemeToggle />
            <Link href="/cart" aria-label={`Cart, ${n} ${n === 1 ? "item" : "items"}`} className="hidden size-11 place-items-center rounded-xl hover:bg-tint md:grid"><span className="relative"><ShoppingBag size={20} />{badge}</span></Link>
            <Link href={user ? "/account" : "/login"} className="btn btn-line btn-sm ml-2 !hidden md:!inline-flex"><UserRound size={18} />{user ? user.name.split(" ")[0] : "Sign in"}</Link>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <Footer />
      <nav aria-label="Quick links" className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {([["/", "Home", <House key="i" size={21} />, true], ["/shop", "Shop", <LayoutGrid key="i" size={21} />], ["/cart", "Cart", <span key="i" className="relative"><ShoppingBag size={21} />{badge}</span>], [user ? "/account" : "/login", user ? "Account" : "Sign in", <UserRound key="i" size={21} />]] as [string, string, ReactNode, boolean?][]).map(([h, l, i, exact]) => (
          <NavLink key={h} href={h} exact={exact} className="flex h-[4.1rem] flex-col items-center justify-center gap-0.5 text-[.95rem] font-medium text-muted" active="!text-brand">{i}{l}</NavLink>
        ))}
      </nav>
    </div>
  );
}

async function Footer() {
  const s = await getSettings();
  const col = (title: string, links: [string, string][]) => (
    <div><h2 className="mb-3 text-base">{title}</h2><ul className="grid gap-2">{links.map(([h, l]) => <li key={h}><Link href={h} className="text-muted hover:text-ink hover:underline">{l}</Link></li>)}</ul></div>
  );
  return (
    <footer className="no-print mt-20 border-t border-line bg-surface">
      <div className="wrap grid grid-cols-2 gap-8 py-12 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 md:col-span-1">
          <Logo name={s.storeName} />
          <p className="mt-3 max-w-xs text-muted">{s.tagline}</p>
          <p className="mt-4 flex items-start gap-2 text-muted"><Headset size={20} className="mt-0.5 shrink-0" /><span>{s.supportHours}{s.supportEmail && <><br /><a className="link" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a></>}{s.whatsapp && <><br /><a className="link" href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`} rel="noopener">WhatsApp</a></>}</span></p>
        </div>
        {col("Shop", [["/shop", "All products"], ["/membership", "Membership"], ["/account/orders", "My orders"], ["/account/refer", "Refer a friend"]])}
        {col("Help", [["/help", "Questions and answers"], ["/support", "Contact us"], ["/legal/delivery", "How delivery works"], ["/legal/refunds", "Refunds"]])}
        {col("Company", [["/legal/about", "About us"], ["/legal/terms", "Terms"], ["/legal/privacy", "Privacy"], ["/legal/copyright", "Copyright complaints"]])}
      </div>
      <div className="wrap border-t border-line py-5 text-muted">© {new Date().getFullYear()} {s.legalName || s.storeName}{s.gstin && ` · GSTIN ${s.gstin}`}. Product names and logos belong to their owners.</div>
    </footer>
  );
}
