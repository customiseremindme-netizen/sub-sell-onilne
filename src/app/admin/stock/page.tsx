import type { Metadata } from "next";
import Link from "@/components/Link";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { addKeys, removeUnsoldKeys } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head, Table } from "@/components/admin";
import { db, licenseKeys, products, variants } from "@/db";
import { requireStaff } from "@/lib/auth";
import { stockFor } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Key stock" };
export default async function Stock({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const me = await requireStaff();
  const plan = Number((await searchParams).plan) || 0;
  const [rows, s] = await Promise.all([db.select({ id: variants.id, v: variants.name, p: products.name, status: products.status }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(eq(products.type, "key")).orderBy(asc(products.name), asc(variants.sort)), getSettings()]);
  const ids = rows.map((r) => r.id);
  const [stock, used] = await Promise.all([stockFor(ids), db.select({ v: licenseKeys.variantId, n: sql<number>`count(*)` }).from(licenseKeys).where(inArray(licenseKeys.variantId, [0, ...ids])).groupBy(licenseKeys.variantId)]);
  return (
    <>
      <Head title="Key stock" intro="Keys are stored encrypted. When you add some, orders that were waiting for stock are delivered by themselves." />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr] xl:items-start">
        <Table head={["Product", ["Free to sell", "right"], ["Added in total", "right"], ""]} empty="No products sell keys yet.">
          {rows.map((r) => { const n = stock.get(r.id) ?? 0; return <tr key={r.id} className={r.id === plan ? "bg-tint" : ""}><td><strong>{r.p}</strong><span className="block text-muted">{r.v}{r.status !== "active" && ", not on sale"}</span></td><td className={`num text-right font-bold ${n === 0 ? "text-bad" : n <= s.lowStockThreshold ? "text-warn" : ""}`}>{n}</td><td className="num text-right">{Number(used.find((u) => u.v === r.id)?.n ?? 0)}</td>
            <td><div className="flex justify-end gap-2"><Link href={`/admin/stock?plan=${r.id}#add`} className="btn btn-line btn-sm">Add</Link>{me.role === "admin" && n > 0 && <ActionForm action={removeUnsoldKeys} hideMessage confirm={`Delete all unsold keys for ${r.p}, ${r.v}? This cannot be undone.`}><input type="hidden" name="variantId" value={r.id} /><Submit className="btn btn-bad btn-sm" busy="…">Clear</Submit></ActionForm>}</div></td></tr>; })}
        </Table>
        {rows.length > 0 && <section id="add" className="card p-5"><h2 className="mb-3 text-xl">Add keys</h2><ActionForm key={plan} action={addKeys} resetOnOk className="grid gap-4"><Field name="variantId" label="Plan" as="select" defaultValue={String(plan || rows[0]!.id)}>{rows.map((r) => <option key={r.id} value={r.id}>{r.p}, {r.v}</option>)}</Field><Field name="keys" label="Keys or codes, one on each line" as="textarea" rows={10} spellCheck={false} autoComplete="off" className="font-mono" hint="Up to 5,000 at a time. Repeats are skipped." /><Submit>Add to stock</Submit></ActionForm></section>}
      </div>
    </>
  );
}
