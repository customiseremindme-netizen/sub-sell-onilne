import type { Metadata } from "next";
import Link from "@/components/Link";
import { asc, eq, like, sql } from "drizzle-orm";
import { importProducts, saveCategory } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head, likeOf, str, Table } from "@/components/admin";
import { Art } from "@/components/Art";
import { Chip } from "@/components/ui";
import { categories, db, orderItems, products, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { rupees, TYPE_LABEL } from "@/lib/format";
import { stockFor } from "@/lib/orders";

export const metadata: Metadata = { title: "Products" };
export default async function Products({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireStaff("admin");
  const q = str((await searchParams).q);
  const [rows, plans, cats, sold] = await Promise.all([
    db.select({ p: products, cat: categories.name, slug: categories.slug }).from(products).leftJoin(categories, eq(categories.id, products.categoryId)).where(q ? like(products.name, likeOf(q)) : undefined).orderBy(sql`field(${products.status}, 'active', 'draft', 'archived')`, asc(products.name)).limit(500),
    db.select().from(variants).where(eq(variants.active, true)), db.select().from(categories).orderBy(asc(categories.sort)),
    db.select({ id: orderItems.productId, n: sql<number>`sum(${orderItems.qty})` }).from(orderItems).where(sql`${orderItems.fulfilment} <> 'pending'`).groupBy(orderItems.productId),
  ]);
  const stock = await stockFor(plans.map((v) => v.id));
  return (
    <>
      <Head title="Products"><Link href="/admin/products/new" className="btn btn-gold">Add a product</Link></Head>
      <form className="mb-4 flex max-w-md gap-2"><input name="q" type="search" defaultValue={q} aria-label="Search products" placeholder="Product name" className="field" /><button className="btn btn-brand">Search</button></form>
      <Table head={["Product", "Delivery", ["Price", "right"], ["In stock", "right"], ["Sold", "right"], "Status"]} empty={q ? "No products match." : "Add your first product to open the shop."}>
        {rows.map(({ p, cat, slug }) => { const mine = plans.filter((v) => v.productId === p.id), prices = mine.map((v) => v.pricePaise), left = mine.reduce((a, v) => a + (stock.get(v.id) ?? 0), 0); return (
          <tr key={p.id}><td><Link href={`/admin/products/${p.id}`} className="flex min-w-56 items-center gap-3"><Art type={p.type} accent={p.accent} image={p.image} name={p.name} cat={slug} className="w-20 shrink-0" /><span><span className="link">{p.name}</span><span className="block text-muted">{cat || "No category"}</span></span></Link></td>
            <td className="whitespace-nowrap">{TYPE_LABEL[p.type]}</td><td className="num whitespace-nowrap text-right">{prices.length ? <>{prices.length > 1 && "from "}{rupees(Math.min(...prices))}</> : "No plans"}</td><td className="num text-right">{p.type === "key" ? left : "–"}</td><td className="num text-right">{Number(sold.find((s) => s.id === p.id)?.n ?? 0)}</td><td><Chip tone={p.status === "active" ? "good" : "plain"}>{{ active: "Live", draft: "Draft", archived: "Archived" }[p.status]}</Chip></td></tr>); })}
      </Table>
      <section className="card mt-8 max-w-3xl p-5"><h2 className="text-xl">Edit many at once in a spreadsheet</h2>
        <p className="mt-1 text-muted">Download the list, change prices or costs in Excel or Google Sheets, save it as CSV and import it here. Each row is one plan. Rows with a new name add a product. Empty cells change nothing. If any row has a mistake, nothing is imported.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3"><a href="/api/admin/products" className="btn btn-line" download>Download products</a>
          <ActionForm action={importProducts} resetOnOk className="flex flex-1 flex-wrap items-end gap-3"><Field name="file" label="CSV file" type="file" accept=".csv,text/csv" wrap="min-w-56 flex-1" className="py-2" /><Submit className="btn btn-brand" busy="Importing…">Import</Submit></ActionForm></div>
      </section>
      <section className="card mt-6 max-w-3xl p-5"><h2 className="mb-3 text-xl">Categories</h2>
        <ul className="grid gap-2">{cats.map((c) => <li key={c.id} className="flex flex-wrap items-end gap-2"><ActionForm action={saveCategory} hideMessage className="flex flex-1 flex-wrap items-end gap-2"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="description" value={c.description ?? ""} /><input name="name" defaultValue={c.name} aria-label="Category name" className="field !w-auto min-w-40 flex-1" /><input name="sort" type="number" min={0} defaultValue={c.sort} aria-label={`Position of ${c.name}`} className="field !w-20" /><Submit className="btn btn-line" busy="…">Save</Submit></ActionForm><ActionForm action={saveCategory} hideMessage confirm={`Delete ${c.name}? Its products stay, without a category.`}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="delete" value="1" /><Submit className="btn btn-bad" busy="…">Delete</Submit></ActionForm></li>)}</ul>
        <ActionForm action={saveCategory} resetOnOk className="mt-5 grid gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"><Field name="name" label="New category" maxLength={80} /><Field name="description" label="Short description" maxLength={255} /><Submit className="btn btn-brand">Add</Submit></ActionForm>
      </section>
    </>
  );
}
