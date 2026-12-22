import { House, LayoutGrid, LifeBuoy, MessageCircle, Receipt, Search, ShoppingBag, UserRound } from "lucide-react";
import Link from "@/components/Link";
import type { ReactNode } from "react";
import { getUser } from "@/lib/auth";
import { readCart } from "@/lib/cart";
import { listCategories } from "@/lib/catalog";
import { getSettings, type Settings } from "@/lib/settings";
import { Logo } from "./Logo";
import { NavLink } from "./NavLink";
import { ThemeToggle } from "./ThemeToggle";

export const whatsappLink = (s: Settings) => (s.whatsapp ? `https://wa.me/${s.whatsapp.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}` : "");

export async function Shell({ children }: { children: ReactNode }) {
  const [s, user, cart, cats] = await Promise.all([getSettings(), getUser(), readCart(), listCategories()]);
  const item = "whitespace-nowrap rounded-lg px-3 py-2 font-medium hover:bg-tint", icon = "grid size-11 shrink-0 place-items-center rounded-xl hover:bg-tint";
  const n = cart.reduce((a, [, q]) => a + q, 0), chat = whatsappLink(s);
  const badge = n > 0 && <span className="num absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-gold px-1 text-[.8rem] font-bold leading-5 text-gold-ink">{n}</span>;
  return (
    <div className="flex min-h-dvh flex-col pb-[4.25rem] md:pb-0">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-lg focus:bg-gold focus:px-4 focus:py-2 focus:text-gold-ink">Skip to content</a>
      {s.announcement && <p className="no-print bg-gold px-4 py-2 text-center font-semibold text-gold-ink">{s.announcement}</p>}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-page/90 backdrop-blur-md">
        <div className="wrap flex h-16 items-center gap-2 lg:gap-3">
          <Logo name={s.storeName} />
          <form action="/shop" role="search" className="relative mx-3 hidden max-w-xl flex-1 md:block lg:mx-6">
            <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
            <input name="q" type="search" aria-label="Search plans" placeholder="Search a plan or app" className="field !min-h-11 !rounded-full !py-1 !pl-10" />
          </form>
          <nav aria-label="Main" className="ml-auto hidden items-center lg:flex">
            <NavLink href="/shop" className={item} active="bg-tint">Browse</NavLink>
            {cats.some((c) => c.slug === "memberships") && <NavLink href="/membership" className={item} active="bg-tint">Membership</NavLink>}
            <NavLink href="/help" className={item} active="bg-tint">Help</NavLink>
          </nav>
          <div className="ml-auto flex items-center lg:ml-0">
            <Link href="/shop#search" aria-label="Search" className={`${icon} md:hidden`}><Search size={20} /></Link>
            {chat && <a href={chat} target="_blank" rel="noopener" aria-label="Chat on WhatsApp" className={icon}><MessageCircle size={20} /></a>}
            <ThemeToggle />
            <Link href="/cart" aria-label={`Cart, ${n} ${n === 1 ? "item" : "items"}`} className={`${icon} !hidden md:!grid`}><span className="relative"><ShoppingBag size={20} />{badge}</span></Link>
            <Link href={user ? "/account" : "/login"} aria-label={user ? "My account" : "Sign in"} className={`${icon} md:!hidden`}><UserRound size={20} /></Link>
            <Link href={user ? "/account" : "/login"} className="btn btn-line btn-sm ml-2 !hidden max-w-40 md:!inline-flex"><UserRound size={18} className="shrink-0" /><span className="truncate">{user ? user.name.split(" ")[0] : "Sign in"}</span></Link>
          </div>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <Footer cats={cats} chat={chat} />
      <nav aria-label="Quick links" className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {([["/", "Home", <House key="i" size={21} />, true], ["/shop", "Browse", <LayoutGrid key="i" size={21} />], ["/cart", "Cart", <span key="i" className="relative"><ShoppingBag size={21} />{badge}</span>], ["/account/orders", "Orders", <Receipt key="i" size={21} />], ["/support", "Support", <LifeBuoy key="i" size={21} />]] as [string, string, ReactNode, boolean?][]).map(([h, l, i, exact]) => (
          <NavLink key={h} href={h} exact={exact} className="flex h-[4.1rem] flex-col items-center justify-center gap-0.5 text-[.9rem] font-medium text-muted" active="!text-brand">{i}{l}</NavLink>
        ))}
      </nav>
    </div>
  );
}

async function Footer({ cats, chat }: { cats: { slug: string; name: string }[]; chat: string }) {
  const s = await getSettings();
  const col = (title: string, links: [string, string][]) => (
    <div><h2 className="mb-3 text-base">{title}</h2><ul className="grid gap-2">{links.map(([h, l]) => <li key={h}><Link href={h} className="text-muted hover:text-ink hover:underline">{l}</Link></li>)}</ul></div>
  );
  return (
    <footer className="no-print mt-20 border-t border-line bg-surface">
      <div className="wrap grid grid-cols-2 gap-8 py-12 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="col-span-2 text-muted md:col-span-1">
          <span className="text-ink"><Logo name={s.storeName} /></span>
          <p className="mt-3 max-w-xs">{s.tagline}</p>
          <address className="mt-4 grid max-w-xs gap-1 not-italic">
            <span>{s.supportHours}</span>
            {s.supportEmail && <a className="link justify-self-start" href={`mailto:${s.supportEmail}`}>{s.supportEmail}</a>}
            {s.supportPhone && <a className="link justify-self-start" href={`tel:${s.supportPhone.replace(/[^\d+]/g, "")}`}>{s.supportPhone}</a>}
            {chat && <a className="link justify-self-start" href={chat} target="_blank" rel="noopener">Chat on WhatsApp</a>}
            {s.address && <span className="mt-1 whitespace-pre-line">{s.address}</span>}
          </address>
        </div>
        {col("Browse", [["/shop", "All plans"], ...cats.slice(0, 6).map((c) => [c.slug === "memberships" ? "/membership" : `/shop?category=${c.slug}`, c.name] as [string, string])])}
        {col("Help", [["/help", "Questions and answers"], ["/support", "Contact us"], ["/support?topic=delivery", "Product not working"], ["/account/orders", "My orders"], ["/account/refer", "Refer a friend"]])}
        {col("Company", [["/legal/about", "About us"], ["/legal/delivery", "Delivery"], ["/legal/refunds", "Refunds"], ["/legal/terms", "Terms"], ["/legal/privacy", "Privacy"], ["/legal/copyright", "Copyright complaints"]])}
      </div>
      <div className="wrap grid gap-1 border-t border-line py-5 text-muted">
        {(s.gstin || s.udyam) && <p>{s.gstin && <>GSTIN {s.gstin} (<a className="link" href="https://services.gst.gov.in/services/searchtp" target="_blank" rel="noopener">check it</a>)</>}{s.gstin && s.udyam && ". "}{s.udyam && <>{s.udyam} (<a className="link" href="https://udyamregistration.gov.in/Udyam_Verify.aspx" target="_blank" rel="noopener">check it</a>)</>}</p>}
        <p>© {new Date().getFullYear()} {s.legalName || s.storeName}. We are an independent shop. Product names belong to their owners, who do not run or endorse this site.</p>
      </div>
    </footer>
  );
}
