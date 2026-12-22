import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { deleteFile, saveVariant } from "@/actions/admin";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { FileUpload } from "@/components/FileUpload";
import { ProductForm } from "@/components/ProductForm";
import { Chip, Notice } from "@/components/ui";
import { categories, db, productFiles, products, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { bytes, day, rupees, termNote } from "@/lib/format";
import { stockFor } from "@/lib/orders";

export const metadata: Metadata = { title: "Edit product" };
type V = typeof variants.$inferSelect;
const PlanForm = ({ v, productId, reset }: { v?: V; productId: number; reset?: boolean }) => (
  <ActionForm action={saveVariant} resetOnOk={reset} className="grid gap-4"><input type="hidden" name="id" value={v?.id ?? 0} /><input type="hidden" name="productId" value={productId} />
    <div className="grid gap-4 sm:grid-cols-3"><Field name="name" label="Plan name" defaultValue={v?.name} placeholder="12 months" maxLength={80} /><Field name="pricePaise" label="Price (₹)" inputMode="decimal" defaultValue={v && v.pricePaise / 100} /><Field name="comparePaise" label="Official price (₹)" inputMode="decimal" defaultValue={v?.comparePaise ? v.comparePaise / 100 : ""} hint="What the brand charges today for the same plan. Shown crossed out" /></div>
    <div className="grid gap-4 sm:grid-cols-3"><Field name="costPaise" label="Supplier cost (₹)" inputMode="decimal" defaultValue={v?.costPaise != null ? v.costPaise / 100 : ""} hint="Private. Used to work out profit" /><Field name="durationDays" label="Runs for (days)" type="number" min={1} defaultValue={v?.durationDays ?? ""} hint="Empty: never ends" /><Field name="warrantyDays" label="Warranty (days)" type="number" min={0} defaultValue={v?.warrantyDays ?? 0} /><Field name="maxPerOrder" label="Most per order" type="number" min={1} max={50} defaultValue={v?.maxPerOrder ?? 1} /><Field name="sort" label="Position" type="number" min={0} defaultValue={v?.sort ?? 0} /></div>
    {v && <Check name="active" defaultChecked={v.active}>On sale</Check>}
    <Submit className={`btn justify-self-start ${v ? "btn-brand" : "btn-gold"}`}>{v ? "Save plan" : "Add plan"}</Submit>
  </ActionForm>
);

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  await requireStaff("admin");
  const id = Number((await params).id);
  const [p] = Number.isInteger(id) ? await db.select().from(products).where(eq(products.id, id)).limit(1) : [];
  if (!p) notFound();
  const [plans, files, cats] = await Promise.all([db.select().from(variants).where(eq(variants.productId, p.id)).orderBy(asc(variants.sort), asc(variants.id)), db.select().from(productFiles).where(eq(productFiles.productId, p.id)), db.select().from(categories).orderBy(asc(categories.sort))]);
  const stock = await stockFor(plans.map((v) => v.id));
  return (
    <>
      <Head title={p.name}>{p.status === "active" && <Link href={`/product/${p.slug}`} className="btn btn-line">See it in the shop</Link>}</Head>
      {((await searchParams).new || p.status === "draft") && <div className="mb-5"><Notice tone="warn">This product is a hidden draft. Add {p.type === "file" ? "a plan and at least one file" : p.type === "key" ? "a plan and some keys" : "a plan"}, then set its status to live.</Notice></div>}
      <div className="grid gap-6 2xl:grid-cols-2 2xl:items-start">
        <div className="grid gap-6">
          <section className="card p-5"><h2 className="mb-3 text-xl">Plans and prices</h2>
            {plans.length > 0 && <ul className="mb-5 divide-y divide-line border-y border-line">{plans.map((v) => <li key={v.id}><details><summary className="fold py-3"><strong className="flex-1">{v.name}</strong><span className="text-muted">{termNote(v.name, v.durationDays)}</span>{p.type === "key" && <span className="num text-muted">{stock.get(v.id)} in stock</span>}{!v.active && <Chip>Off</Chip>}{v.costPaise !== null && <Chip tone={v.pricePaise > v.costPaise ? "good" : "bad"}>{v.pricePaise > v.costPaise ? `${rupees(v.pricePaise - v.costPaise)} profit` : "Sold at a loss"}</Chip>}<strong className="num">{rupees(v.pricePaise)}</strong></summary><div className="pb-5 pt-2"><PlanForm v={v} productId={p.id} />{p.type === "key" && <p className="mt-3"><Link className="link" href={`/admin/stock?plan=${v.id}`}>Add keys for this plan</Link></p>}</div></details></li>)}</ul>}
            <details open={!plans.length}><summary className="link inline-block">Add a plan</summary><div className="mt-4"><PlanForm key={plans.length} productId={p.id} reset /></div></details>
          </section>
          {p.type === "file" && <section className="card p-5"><h2 className="mb-3 text-xl">Files</h2>
            {files.length > 0 && <ul className="mb-4 divide-y divide-line border-y border-line">{files.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-3 py-2.5"><span className="min-w-0 flex-1"><strong className="break-all">{f.name}</strong><span className="block text-muted">{bytes(f.size)}, added {day(f.createdAt)}, {f.downloads} downloads</span></span><a href={`/api/download/${f.id}`} className="btn btn-line btn-sm">Open</a><ActionForm action={deleteFile} hideMessage confirm={`Delete ${f.name}? People who bought it can no longer download it.`}><input type="hidden" name="id" value={f.id} /><Submit className="btn btn-bad btn-sm" busy="…">Delete</Submit></ActionForm></li>)}</ul>}
            <FileUpload productId={p.id} /></section>}
        </div>
        <ProductForm key={p.updatedAt.getTime()} p={p} cats={cats} />
      </div>
    </>
  );
}
