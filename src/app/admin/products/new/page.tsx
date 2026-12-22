import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { Head } from "@/components/admin";
import { ProductForm } from "@/components/ProductForm";
import { categories, db } from "@/db";
import { requireStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Add a product" };
export default async function NewProduct() {
  await requireStaff("admin");
  return <div className="max-w-3xl"><Head title="Add a product" intro="It stays hidden until you add a plan and switch it to live. Sell only what you own or are authorised to resell." /><ProductForm cats={await db.select().from(categories).orderBy(asc(categories.sort))} /></div>;
}
