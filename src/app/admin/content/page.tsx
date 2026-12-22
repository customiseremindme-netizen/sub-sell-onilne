import type { Metadata } from "next";
import Link from "@/components/Link";
import { asc } from "drizzle-orm";
import { saveFaq, savePage } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { db, faqs, pages } from "@/db";
import { requireStaff } from "@/lib/auth";
import { day } from "@/lib/format";

export const metadata: Metadata = { title: "Pages and answers" };
export default async function Content() {
  await requireStaff("admin");
  const [ps, fs] = await Promise.all([db.select().from(pages), db.select().from(faqs).orderBy(asc(faqs.sort), asc(faqs.id))]);
  return (
    <div className="max-w-4xl">
      <Head title="Pages and answers" intro="Words in double braces, like {{legal_name}} and {{refund_days}}, are filled in from Settings. Have a lawyer check the legal pages before you open." />
      <section className="card mb-6 p-5"><h2 className="mb-2 text-xl">Pages</h2><ul className="divide-y divide-line">{ps.map((p) => <li key={p.slug}><details><summary className="fold py-3"><strong className="flex-1">{p.title}</strong><span className="text-muted max-sm:hidden">Changed {day(p.updatedAt)}</span></summary><ActionForm action={savePage} className="grid gap-4 pb-5 pt-2"><input type="hidden" name="slug" value={p.slug} /><Field name="title" label="Title" defaultValue={p.title} maxLength={120} /><Field name="body" label="Text" as="textarea" rows={18} defaultValue={p.body} hint="Use ## for headings, - for lists, **bold** and [link text](/path)." /><div className="flex flex-wrap gap-3"><Submit className="btn btn-gold">Publish</Submit><Link href={`/legal/${p.slug}`} className="btn btn-line">View page</Link></div></ActionForm></details></li>)}</ul></section>
      <section className="card p-5"><h2 className="mb-2 text-xl">Common questions</h2><ul className="divide-y divide-line">{fs.map((f) => <li key={f.id}><details><summary className="fold py-3 font-semibold">{f.question}</summary><div className="grid gap-3 pb-5 pt-2"><ActionForm action={saveFaq} className="grid gap-3"><input type="hidden" name="id" value={f.id} /><Field name="question" label="Question" defaultValue={f.question} maxLength={200} /><Field name="answer" label="Answer" as="textarea" rows={4} defaultValue={f.answer} /><Field name="sort" label="Position" type="number" min={0} defaultValue={f.sort} wrap="w-32" /><Submit className="btn btn-brand justify-self-start">Save</Submit></ActionForm><ActionForm action={saveFaq} hideMessage confirm="Delete this question?"><input type="hidden" name="id" value={f.id} /><input type="hidden" name="delete" value="1" /><Submit className="btn btn-bad btn-sm">Delete</Submit></ActionForm></div></details></li>)}</ul>
        <details className="mt-4"><summary className="link inline-block">Add a question</summary><ActionForm action={saveFaq} resetOnOk className="mt-3 grid gap-3"><Field name="question" label="Question" maxLength={200} /><Field name="answer" label="Answer" as="textarea" rows={4} /><input type="hidden" name="sort" value={fs.length} /><Submit className="btn btn-gold justify-self-start">Add</Submit></ActionForm></details></section>
    </div>
  );
}
