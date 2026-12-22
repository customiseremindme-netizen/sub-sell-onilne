import { asc, eq } from "drizzle-orm";
import { categories, db, products, variants } from "@/db";
import { audit, getUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { COLUMNS, csvRow, type Column } from "@/lib/sheet";

/** Every product and plan as a spreadsheet that can be edited and imported again. It holds supplier costs, so admins only. */
export async function GET() {
  const user = await getUser();
  if (user?.role !== "admin" || (!user.totpEnabledAt && (await getSettings()).requireAdmin2fa)) return new Response("Not allowed", { status: 403 });
  await audit(user, "products.export");
  const rows = await db.select({ p: products, v: variants, cat: categories.name }).from(products).innerJoin(variants, eq(variants.productId, products.id)).leftJoin(categories, eq(categories.id, products.categoryId))
    .orderBy(asc(products.name), asc(variants.sort), asc(variants.id));
  const r = (p: number | null) => (p === null ? "" : p / 100);
  const seen = new Set<number>();
  const lines = rows.map(({ p, v, cat }) => {
    const first = !seen.has(p.id); seen.add(p.id);
    const all: Record<Column, unknown> = {
      product: p.name, category: cat, status: p.status, type: p.type, summary: p.tagline, access: p.access, delivery_time: p.deliveryTime, ask_buyer: p.activationPrompt, colour: p.accent,
      plan: v.name, days: v.durationDays, price: r(v.pricePaise), official_price: r(v.comparePaise), supplier_cost: r(v.costPaise), warranty_days: v.warrantyDays, most_per_order: v.maxPerOrder,
      about: first ? p.description : "", how_to: first ? p.howTo : "", important: first ? p.important : "", supplier_note: first ? p.supplierNote : "",
    };
    return csvRow(COLUMNS.map((c) => all[c]));
  });
  return new Response("\ufeff" + csvRow([...COLUMNS]) + lines.join(""), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="products-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
