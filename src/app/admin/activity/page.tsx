import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { retryEmail, runJobsNow, sendTestEmail } from "@/actions/admin";
import Link from "@/components/Link";
import { ActionForm, Submit } from "@/components/ActionForm";
import { Head, PAGE_SIZE, pageOf, Pager, str, Table, Tabs } from "@/components/admin";
import { Chip, Notice } from "@/components/ui";
import { auditLogs, db, emails, jobRuns } from "@/db";
import { requireStaff } from "@/lib/auth";
import { smtp } from "@/lib/connect";
import { dayTime } from "@/lib/format";

export const metadata: Metadata = { title: "Activity" };
const MAIL = { sent: ["Sent", "good"], queued: ["Waiting", "plain"], failed: ["Failed", "bad"], not_configured: ["Email not connected", "warn"] } as const;
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaff("admin");
  const sp = await searchParams, show = str(sp.show) || "log", page = pageOf(sp.page), lim = PAGE_SIZE + 1, off = (page - 1) * PAGE_SIZE;
  let n = 0, body;
  if (show === "email") {
    const rows = await db.select({ id: emails.id, to: emails.to, subject: emails.subject, status: emails.status, error: emails.lastError, at: emails.createdAt }).from(emails).orderBy(desc(emails.id)).limit(lim).offset(off);
    n = rows.length;
    body = <><div className="mb-4 flex flex-wrap items-center gap-3">{!(await smtp()).ready && <Notice tone="warn">Email is not connected yet. <Link href="/admin/settings#email" className="font-semibold underline">Connect it in Settings</Link></Notice>}<ActionForm action={sendTestEmail}><Submit className="btn btn-line">Send me a test email</Submit></ActionForm></div>
      <Table head={["When", "To", "Subject", "Status", ""]} empty="No emails yet.">{rows.slice(0, PAGE_SIZE).map((e) => <tr key={e.id}><td className="whitespace-nowrap">{dayTime(e.at)}</td><td>{e.to.startsWith("push:") ? "Phone alert" : e.to}</td><td>{e.subject}</td><td><Chip tone={MAIL[e.status][1]}>{MAIL[e.status][0]}</Chip>{e.error && <span className="mt-1 block max-w-xs break-words text-muted">{e.error}</span>}</td><td>{(e.status === "failed" || e.status === "not_configured") && <ActionForm action={retryEmail} hideMessage><input type="hidden" name="id" value={e.id} /><Submit className="btn btn-line btn-sm" busy="…">Try again</Submit></ActionForm>}</td></tr>)}</Table></>;
  } else if (show === "jobs") {
    const rows = await db.select().from(jobRuns).orderBy(desc(jobRuns.id)).limit(lim).offset(off);
    n = rows.length;
    body = <><ActionForm action={runJobsNow} className="mb-4"><Submit className="btn btn-line" busy="Running…">Run now</Submit></ActionForm><Table head={["When", "Result", ["Took", "right"]]} empty="Automation has not run yet.">{rows.slice(0, PAGE_SIZE).map((j) => <tr key={j.id}><td className="whitespace-nowrap">{dayTime(j.startedAt)}</td><td>{!j.ok && <Chip tone="bad">Problem</Chip>} {j.summary}</td><td className="num whitespace-nowrap text-right">{j.ms} ms</td></tr>)}</Table></>;
  } else {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(lim).offset(off);
    n = rows.length;
    body = <Table head={["When", "Who", "What", "Details", "IP address"]} empty="Nothing recorded yet.">{rows.slice(0, PAGE_SIZE).map((a) => <tr key={a.id}><td className="whitespace-nowrap">{dayTime(a.createdAt)}</td><td>{a.actor}</td><td><code>{a.action}</code></td><td className="min-w-52 break-words">{a.detail}</td><td className="num">{a.ip}</td></tr>)}</Table>;
  }
  return <><Head title="Activity" /><Tabs now={show} items={[["/admin/activity", "Who did what", "log"], ["/admin/activity?show=email", "Emails", "email"], ["/admin/activity?show=jobs", "Automation", "jobs"]]} />{body}<Pager page={page} more={n > PAGE_SIZE} base="/admin/activity" q={{ show }} /></>;
}
