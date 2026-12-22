import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { Invoice } from "@/components/Invoice";
import { db, orders } from "@/db";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Invoice" };
export default async function InvoicePage({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const u = await requireUser(`/account/orders/${number}/invoice`);
  const [o] = await db.select().from(orders).where(and(eq(orders.number, number), eq(orders.userId, u.id))).limit(1);
  if (!o?.paidAt) notFound();
  return <Invoice o={o} />;
}
