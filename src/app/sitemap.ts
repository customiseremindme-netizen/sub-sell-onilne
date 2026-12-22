import type { MetadataRoute } from "next";
import { eq } from "drizzle-orm";
import { db, pages, products } from "@/db";
import { listCategories } from "@/lib/catalog";
import { APP_URL } from "@/lib/env";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [ps, legal, cats] = await Promise.all([db.select({ s: products.slug, at: products.updatedAt }).from(products).where(eq(products.status, "active")), db.select({ s: pages.slug, at: pages.updatedAt }).from(pages), listCategories()]);
  return [
    ...["", "/shop", "/membership", "/help", "/support"].map((p) => ({ url: APP_URL + p })),
    ...cats.map((c) => ({ url: `${APP_URL}/shop?category=${c.slug}` })),
    ...ps.map((p) => ({ url: `${APP_URL}/product/${p.s}`, lastModified: p.at })), ...legal.map((p) => ({ url: `${APP_URL}/legal/${p.s}`, lastModified: p.at })),
  ];
}
