import { and, desc, inArray, lt } from "drizzle-orm";
import { db, orderItems, orders } from "@/db";
import { audit, getUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

// A leading =, +, -, @ or tab would run as a formula when the file is opened in a spreadsheet.
const cell = (v: unknown) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
const HEAD = ["Order", "Invoice", "Status", "Placed (UTC)", "Paid (UTC)", "Customer", "Email", "Phone", "State", "GSTIN", "Items", "Subtotal", "Discount", "Code", "Store credit", "Total", "GST rate", "GST included", "Refunded", "Supplier cost", "Payment", "Payment reference"];

export async function GET() {
  const user = await getUser();
  if (user?.role !== "admin" || (!user.totpEnabledAt && (await getSettings()).requireAdmin2fa)) return new Response("Not allowed", { status: 403 });
  await audit(user, "orders.export");
  let before: number | null = null, first = true;
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async pull(c) {
      if (first) { first = false; c.enqueue(enc.encode("\ufeff" + HEAD.map(cell).join(",") + "\r\n")); }
      const rows = await db.select().from(orders).where(and(before ? lt(orders.id, before) : undefined)).orderBy(desc(orders.id)).limit(500);
      if (!rows.length) return c.close();
      before = rows.at(-1)!.id;
      const items = await db.select().from(orderItems).where(inArray(orderItems.orderId, rows.map((o) => o.id)));
      const t = (d: Date | null) => (d ? d.toISOString().slice(0, 19).replace("T", " ") : "");
      const r = (p: number) => (p / 100).toFixed(2);
      c.enqueue(enc.encode(rows.map((o) => [o.number, o.invoiceNo, o.status, t(o.createdAt), t(o.paidAt), o.billingName, o.email, o.billingPhone, o.billingState, o.billingGstin, items.filter((i) => i.orderId === o.id).map((i) => `${i.qty} x ${i.productName} (${i.variantName})`).join("; "), r(o.subtotalPaise), r(o.discountPaise), o.couponCode, r(o.creditPaise), r(o.totalPaise), o.taxRate, r(o.taxPaise), r(o.refundedPaise + o.refundedCreditPaise), r(items.filter((i) => i.orderId === o.id).reduce((a, i) => a + (i.costPaise ?? 0) * i.qty, 0)), o.provider, o.providerPaymentId].map(cell).join(",") + "\r\n").join("")));
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="orders-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
}
