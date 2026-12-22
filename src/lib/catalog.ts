import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, like, or, sql } from "drizzle-orm";
import { categories, db, grants, orderItems, orders, products, reviews, users, variants } from "@/db";
import { stockFor } from "./orders";

export type Card = Awaited<ReturnType<typeof listProducts>>[number];

async function withVariants<T extends { id: number; type: string }>(rows: T[]) {
  const ids = rows.map((r) => r.id);
  const vs = ids.length ? await db.select().from(variants).where(and(inArray(variants.productId, ids), eq(variants.active, true))).orderBy(asc(variants.sort), asc(variants.pricePaise)) : [];
  const keyIds = new Set(rows.filter((r) => r.type === "key").map((r) => r.id));
  const stock = await stockFor(vs.filter((v) => keyIds.has(v.productId)).map((v) => v.id));
  return rows.map((r) => ({ ...r, variants: vs.filter((v) => v.productId === r.id).map(({ costPaise: _private, ...v }) => ({ ...v, stock: stock.has(v.id) ? stock.get(v.id)! : null })) }));
}

export async function listProducts(f: { q?: string; category?: string; type?: string; featured?: boolean; membership?: boolean; sort?: string; limit?: number; ids?: number[] } = {}) {
  const term = f.q?.trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
  const rows = await db.select({ id: products.id, slug: products.slug, name: products.name, tagline: products.tagline, type: products.type, accent: products.accent, image: products.image, inMembership: products.inMembership, featured: products.featured, access: products.access, deliveryTime: products.deliveryTime, asks: products.activationPrompt, category: categories.name, cat: categories.slug })
    .from(products).leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(eq(products.status, "active"),
      term ? or(like(products.name, `%${term}%`), like(products.tagline, `%${term}%`), like(categories.name, `%${term}%`)) : undefined,
      f.category ? eq(categories.slug, f.category) : undefined, f.type ? eq(products.type, f.type as "key") : undefined,
      f.featured ? eq(products.featured, true) : undefined, f.membership ? eq(products.inMembership, true) : undefined, f.ids ? inArray(products.id, f.ids.length ? f.ids : [0]) : undefined))
    .orderBy(desc(products.featured), desc(products.createdAt), asc(products.id)).limit(f.limit ?? 200);
  const out = (await withVariants(rows)).filter((p) => p.variants.length);
  const from = (p: (typeof out)[number]) => Math.min(...p.variants.map((v) => v.pricePaise));
  if (f.sort === "low") out.sort((a, b) => from(a) - from(b));
  if (f.sort === "high") out.sort((a, b) => from(b) - from(a));
  if (f.sort === "name") out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

export async function getProduct(slug: string) {
  const [r] = await db.select({ p: products, cat: categories.slug, category: categories.name }).from(products).leftJoin(categories, eq(categories.id, products.categoryId)).where(and(eq(products.slug, slug), eq(products.status, "active"))).limit(1);
  if (!r) return null;
  const { supplierNote: _private, ...p } = r.p;
  return (await withVariants([{ ...p, cat: r.cat, category: r.category }]))[0]!;
}

export async function getMembership() {
  const [r] = await db.select().from(products).where(and(eq(products.type, "membership"), eq(products.status, "active"))).orderBy(desc(products.featured), asc(products.id)).limit(1);
  if (!r) return null;
  const { supplierNote: _private, ...p } = r;
  const full = (await withVariants([p]))[0]!;
  return full.variants.length ? full : null;
}

export const listCategories = () =>
  db.select({ slug: categories.slug, name: categories.name, description: categories.description, n: sql<number>`count(${products.id})` }).from(categories)
    .innerJoin(products, and(eq(products.categoryId, categories.id), eq(products.status, "active"))).groupBy(categories.id).orderBy(asc(categories.sort), asc(categories.name));

export const productReviews = (productId?: number, limit = 20) =>
  db.select({ id: reviews.id, rating: reviews.rating, body: reviews.body, at: reviews.createdAt, name: users.name, product: products.name, slug: products.slug }).from(reviews)
    .innerJoin(users, eq(users.id, reviews.userId)).innerJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.status, "published"), productId ? eq(reviews.productId, productId) : undefined)).orderBy(desc(reviews.createdAt)).limit(limit);

export async function ownedProduct(userId: number, productId: number) {
  const [g] = await db.select({ endsAt: grants.endsAt, order: orderItems.orderId }).from(grants).innerJoin(orderItems, eq(orderItems.id, grants.orderItemId))
    .where(and(eq(grants.userId, userId), eq(grants.productId, productId), eq(grants.status, "active"))).orderBy(desc(grants.endsAt)).limit(1);
  return g ?? null;
}

/** Product ids by paid units in the last 30 days, most first. Empty until there are enough real sales to say so. */
export async function bestSellers() {
  const n = sql<number>`cast(sum(${orderItems.qty}) as signed)`;
  const rows = await db.select({ id: orderItems.productId, n }).from(orderItems).innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(isNotNull(orders.paidAt), gte(orders.paidAt, new Date(Date.now() - 30 * 86400000)))).groupBy(orderItems.productId).having(gte(n, 3)).orderBy(desc(n)).limit(8);
  return rows.map((r) => r.id);
}
