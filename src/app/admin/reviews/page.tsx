import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { moderateReview } from "@/actions/admin";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Head, PAGE_SIZE, pageOf, Pager, str, Tabs } from "@/components/admin";
import { Empty, Stars } from "@/components/ui";
import { db, products, reviews, users } from "@/db";
import { requireStaff } from "@/lib/auth";
import { day } from "@/lib/format";

export const metadata: Metadata = { title: "Reviews" };
export default async function Reviews({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff();
  const sp = await searchParams, show = (["published", "hidden"].includes(str(sp.show)) ? str(sp.show) : "pending") as "pending" | "published" | "hidden", page = pageOf(sp.page);
  const rows = await db.select({ r: reviews, p: products.name, u: users.name }).from(reviews).innerJoin(products, eq(products.id, reviews.productId)).innerJoin(users, eq(users.id, reviews.userId)).where(eq(reviews.status, show)).orderBy(desc(reviews.id)).limit(PAGE_SIZE + 1).offset((page - 1) * PAGE_SIZE);
  const Go = ({ id, to, label }: { id: number; to: string; label: string }) => <ActionForm action={moderateReview} hideMessage><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={to} /><Submit className={`btn btn-sm ${to === "published" ? "btn-brand" : "btn-line"}`} busy="…">{label}</Submit></ActionForm>;
  return (
    <>
      <Head title="Reviews" intro="Only people who bought a product can review it. Hide spam and abuse, not honest criticism: hiding bad reviews misleads buyers." />
      <Tabs now={show} items={[["/admin/reviews", "New", "pending"], ["/admin/reviews?show=published", "Published", "published"], ["/admin/reviews?show=hidden", "Hidden", "hidden"]]} />
      {rows.length ? <ul className="grid max-w-3xl gap-3">{rows.slice(0, PAGE_SIZE).map(({ r, p, u }) => <li key={r.id} className="card p-5"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{p}</strong><Stars n={r.rating} /></div><p className="my-2 whitespace-pre-wrap break-words">{r.body}</p><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-muted">{u}, {day(r.createdAt)}</span><span className="flex gap-2">{show !== "published" && <Go id={r.id} to="published" label="Publish" />}{show !== "hidden" && <Go id={r.id} to="hidden" label="Hide" />}</span></div></li>)}</ul> : <Empty title={show === "pending" ? "No new reviews" : "Nothing here"} />}
      <Pager page={page} more={rows.length > PAGE_SIZE} base="/admin/reviews" q={{ show }} />
    </>
  );
}
