import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { saveCoupon } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head, Table } from "@/components/admin";
import { Chip } from "@/components/ui";
import { coupons, db } from "@/db";
import { requireStaff } from "@/lib/auth";
import { dayTime, rupees } from "@/lib/format";

export const metadata: Metadata = { title: "Discount codes" };
export default async function Coupons() {
  await requireStaff("admin");
  const rows = await db.select().from(coupons).orderBy(desc(coupons.id)).limit(300);
  const now = new Date();
  return (
    <>
      <Head title="Discount codes" />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr] xl:items-start">
        <Table head={["Code", "Discount", "Rules", ["Used", "right"], "Status", ""]} empty="No codes yet.">
          {rows.map((c) => { const full = c.usageLimit !== null && c.usedCount >= c.usageLimit, state = !c.active ? "Off" : c.endsAt && c.endsAt < now ? "Ended" : full ? "Used up" : c.startsAt && c.startsAt > now ? "Not started" : "On"; return (
            <tr key={c.id}><td><strong className="font-mono">{c.code}</strong></td><td className="num whitespace-nowrap">{c.type === "percent" ? `${c.value}%` : rupees(c.value)}{c.maxDiscountPaise ? `, up to ${rupees(c.maxDiscountPaise)}` : ""}</td><td className="text-muted">{[c.minPaise && `Orders from ${rupees(c.minPaise)}`, `${c.perUser} per customer`, c.startsAt && `From ${dayTime(c.startsAt)}`, c.endsAt && `Until ${dayTime(c.endsAt)}`].filter(Boolean).join(". ")}</td><td className="num text-right">{c.usedCount}{c.usageLimit !== null && ` / ${c.usageLimit}`}</td><td><Chip tone={state === "On" ? "good" : "plain"}>{state}</Chip></td>
              <td><ActionForm action={saveCoupon} hideMessage><input type="hidden" name="id" value={c.id} /><input type="hidden" name="toggle" value="1" /><Submit className="btn btn-line btn-sm" busy="…">Turn {c.active ? "off" : "on"}</Submit></ActionForm></td></tr>); })}
        </Table>
        <section className="card p-5"><h2 className="mb-3 text-xl">New code</h2><ActionForm action={saveCoupon} resetOnOk className="grid gap-4">
          <Field name="code" label="Code" maxLength={32} autoCapitalize="characters" className="uppercase" placeholder="WELCOME10" />
          <div className="grid gap-4 sm:grid-cols-2"><Field name="type" label="Type" as="select" defaultValue="percent"><option value="percent">Percent off</option><option value="flat">Rupees off</option></Field><Field name="value" label="Percent or rupees" inputMode="decimal" /><Field name="minPaise" label="Smallest order (₹)" inputMode="decimal" placeholder="None" /><Field name="maxDiscountPaise" label="Most it can take off (₹)" inputMode="decimal" placeholder="No limit" /><Field name="usageLimit" label="Total uses" type="number" min={1} placeholder="No limit" /><Field name="perUser" label="Uses per customer" type="number" min={1} defaultValue={1} /><Field name="startsAt" label="Starts" type="datetime-local" /><Field name="endsAt" label="Ends" type="datetime-local" /></div>
          <p className="text-muted">Times are Indian time.</p><Submit>Create code</Submit></ActionForm></section>
      </div>
    </>
  );
}
