import type { Metadata } from "next";
import { Activity, BadgePercent, Boxes, ExternalLink, FileText, KeySquare, LayoutDashboard, LifeBuoy, LogOut, MessageSquareQuote, Receipt, RefreshCw, Settings, Users } from "lucide-react";
import Link from "@/components/Link";
import type { ReactNode } from "react";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { logout } from "@/actions/auth";
import { AdminMenu } from "@/components/AdminMenu";
import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { ThemeToggle } from "@/components/ThemeToggle";
import { db, orderItems, orders, reviews, tickets } from "@/db";
import { requireStaff } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: { index: false }, manifest: "/admin.webmanifest", appleWebApp: { capable: true, title: "Shop admin", statusBarStyle: "black-translucent" } };

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = await requireStaff();
  const n = sql<number>`count(*)`;
  const [s, [todo], [open], [rev]] = await Promise.all([
    getSettings(),
    db.select({ n: sql<number>`count(distinct ${orders.id})` }).from(orders).leftJoin(orderItems, eq(orderItems.orderId, orders.id)).where(or(eq(orders.status, "review"), and(isNotNull(orders.paidAt), inArray(orderItems.fulfilment, ["awaiting_manual", "awaiting_stock"])))),
    db.select({ n }).from(tickets).where(eq(tickets.status, "open")), db.select({ n }).from(reviews).where(eq(reviews.status, "pending")),
  ]);
  const admin = me.role === "admin";
  const nav = [
    ["/admin", "Overview", LayoutDashboard, 0, true], ["/admin/orders", "Orders", Receipt, todo!.n], ...(admin ? [["/admin/products", "Products", Boxes]] : []), ["/admin/stock", "Key stock", KeySquare],
    ...(admin ? [["/admin/subscriptions", "Subscriptions", RefreshCw], ["/admin/customers", "Customers", Users], ["/admin/coupons", "Discount codes", BadgePercent]] : []),
    ["/admin/tickets", "Support", LifeBuoy, open!.n], ["/admin/reviews", "Reviews", MessageSquareQuote, rev!.n], ...(admin ? [["/admin/content", "Pages and answers", FileText], ["/admin/settings", "Settings", Settings], ["/admin/activity", "Activity", Activity]] : []),
  ] as [string, string, typeof Receipt, number?, boolean?][];
  const links = nav.map(([h, l, I, badge, exact]) => (
    <li key={h}><NavLink href={h} exact={exact} className="flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium text-muted hover:bg-tint" active="bg-tint !text-ink"><I size={19} />{l}{Number(badge) > 0 && <span className="num ml-auto rounded-full bg-gold px-2 text-[.9rem] font-bold text-gold-ink">{badge}</span>}</NavLink></li>
  ));
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="border-line bg-surface max-lg:border-b lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-r">
        <div className="flex h-16 items-center justify-between px-4"><Logo name={s.storeName} href="/admin" /><ThemeToggle /></div>
        <AdminMenu items={nav.map(([h, l]) => [h, l])}>
        <nav aria-label="Admin" className="lg:flex-1 lg:overflow-y-auto lg:px-3 lg:pb-2"><ul className="grid gap-1 max-lg:sm:grid-cols-3 max-sm:grid-cols-2 lg:gap-0.5">{links}</ul></nav>
        <div className="border-t border-line p-3 max-lg:mt-2"><p className="truncate px-3 text-muted">{me.name}, {me.role === "admin" ? "administrator" : "staff"}</p>
          <Link href="/" className="flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium text-muted hover:bg-tint"><ExternalLink size={18} />View shop</Link><form action={logout}><button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 font-medium text-muted hover:bg-tint"><LogOut size={18} />Sign out</button></form></div>
        </AdminMenu>
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-9 lg:py-8">{children}</main>
    </div>
  );
}
