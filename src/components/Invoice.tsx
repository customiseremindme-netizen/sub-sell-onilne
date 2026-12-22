import { eq } from "drizzle-orm";
import { db, orderItems, type orders } from "@/db";
import { day, rupees } from "@/lib/format";
import { splitGst } from "@/lib/pricing";
import { getSettings } from "@/lib/settings";
import { PrintButton } from "./PrintButton";

export async function Invoice({ o }: { o: typeof orders.$inferSelect }) {
  const s = await getSettings();
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id));
  const net = o.subtotalPaise - o.discountPaise;
  const g = splitGst(o.taxPaise, s.sellerState, o.billingState);
  const rows: [string, number][] = [
    ["Subtotal", o.subtotalPaise], ...(o.discountPaise ? [["Discount", -o.discountPaise] as [string, number]] : []),
    ...(o.taxPaise ? [["Taxable value", net - o.taxPaise] as [string, number], ...(g.igst ? [[`IGST ${o.taxRate}%`, g.igst]] : [[`CGST ${o.taxRate / 2}%`, g.cgst], [`SGST ${o.taxRate / 2}%`, g.sgst]]) as [string, number][]] : []),
    ["Invoice total", net], ...(o.creditPaise ? [["Paid with store credit", o.creditPaise] as [string, number]] : []), ["Paid", o.totalPaise],
  ];
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex justify-end"><PrintButton /></div>
      <article className="card bg-white p-6 text-[#24143a] sm:p-9">
        <header className="flex flex-wrap justify-between gap-6"><div><h1 className="text-2xl">{o.taxPaise ? "Tax invoice" : "Invoice"}</h1><p className="num mt-1">{o.invoiceNo}<br />{day(o.paidAt)}</p></div><div className="text-right"><strong>{s.legalName || s.storeName}</strong><p className="max-w-64 whitespace-pre-line">{s.address}{s.gstin && <><br />GSTIN {s.gstin}</>}</p></div></header>
        <section className="mt-7"><h2 className="text-base">Billed to</h2><p>{o.billingName}<br />{o.email}{o.billingPhone && <><br />{o.billingPhone}</>}{o.billingState && <><br />{o.billingState}, India</>}{o.billingGstin && <><br />GSTIN {o.billingGstin}</>}</p></section>
        <table className="mt-7 w-full"><thead><tr className="border-b-2 border-[#24143a] text-left"><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Price</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>{items.map((i) => <tr key={i.id} className="border-b border-[#dcd2ea]"><td className="py-2.5 pr-3">{i.productName}<span className="block opacity-75">{i.variantName}</span></td><td className="num py-2.5 text-right">{i.qty}</td><td className="num py-2.5 text-right">{rupees(i.unitPaise)}</td><td className="num py-2.5 text-right">{rupees(i.unitPaise * i.qty)}</td></tr>)}</tbody></table>
        <dl className="ml-auto mt-4 grid max-w-72 gap-1">{rows.map(([k, v]) => <div key={k} className={`flex justify-between ${k === "Invoice total" ? "border-t border-[#24143a] pt-1 font-bold" : ""}`}><dt>{k}</dt><dd className="num">{rupees(v)}</dd></div>)}</dl>
        <p className="mt-8 opacity-75">Order {o.number}. {o.taxPaise ? "Prices include GST. " : ""}This is a computer-generated invoice and needs no signature.</p>
      </article>
    </div>
  );
}
