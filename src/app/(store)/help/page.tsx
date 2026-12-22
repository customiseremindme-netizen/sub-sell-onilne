import type { Metadata } from "next";
import { Plus } from "lucide-react";
import Link from "@/components/Link";
import { asc } from "drizzle-orm";
import { db, faqs } from "@/db";
import { Markdown } from "@/lib/markdown";
import { fillIn } from "@/lib/pages";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Questions and answers", alternates: { canonical: "/help" } };

export default async function Help() {
  const [s, list] = await Promise.all([getSettings(), db.select().from(faqs).orderBy(asc(faqs.sort), asc(faqs.id))]);
  return (
    <div className="wrap max-w-3xl pt-10 lg:pt-14">
      <h1 className="text-[clamp(2rem,5vw,3rem)]">Questions and answers</h1>
      <div className="card mt-8 divide-y divide-line">{list.map((f) => <details key={f.id} className="px-5"><summary className="flex items-center justify-between gap-4 py-4 text-lg font-semibold">{f.question}<Plus size={20} className="turn shrink-0 text-brand" /></summary><div className="pb-4 text-muted"><Markdown text={fillIn(f.answer, s)} /></div></details>)}</div>
      <p className="mt-8 text-lg">Not answered here? <Link className="link" href="/support">Contact us</Link></p>
    </div>
  );
}
