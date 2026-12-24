import type { Metadata } from "next";
import Link from "@/components/Link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { updateCustomer } from "@/actions/admin";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { Head } from "@/components/admin";
import { PasswordLink } from "@/components/PasswordLink";
import { Chip, OrderChip } from "@/components/ui";
import { creditLedger, db, grants, orders, products, tickets, users } from "@/db";
import { requireStaff } from "@/lib/auth";
import { dialable } from "@/lib/delivery";
import { day, dayTime, rupees } from "@/lib/format";
import { creditBalance, expiryText } from "@/lib/orders";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Customer" };
export default async function Customer({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireStaff("admin");
  const id = Number((await params).id);
  const [u] = Number.isInteger(id) ? await db.select().from(users).where(eq(users.id, id)).limit(1) : [];
  if (!u) notFound();
  const [os, gs, credit, balance, ts] = await Promise.all([
    db.select().from(orders).where(eq(orders.userId, id)).orderBy(desc(orders.id)).limit(50), db.select({ g: grants, name: products.name }).from(grants).innerJoin(products, eq(products.id, grants.productId)).where(eq(grants.userId, id)).orderBy(desc(grants.id)).limit(50),
    db.select().from(creditLedger).where(eq(creditLedger.userId, id)).orderBy(desc(creditLedger.id)).limit(20), creditBalance(id), db.select().from(tickets).where(eq(tickets.userId, id)).orderBy(desc(tickets.id)).limit(10),
  ]);
  const Do = ({ what, label, ask, bad }: { what: string; label: string; ask: string; bad?: boolean }) => <ActionForm action={updateCustomer} confirm={ask} hideMessage={false}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="do" value={what} /><Submit className={`btn ${bad ? "btn-bad" : "btn-line"}`}>{label}</Submit></ActionForm>;
  return (
    <>
      <Head title={<span className="flex flex-wrap items-center gap-3">{u.name}{u.status !== "active" && <Chip tone="bad">{u.status === "suspended" ? "Suspended" : "Deleted"}</Chip>}{u.role !== "customer" && <Chip tone="brand">{u.role === "admin" ? "Administrator" : "Staff"}</Chip>}</span>} intro={`${u.email}, joined ${day(u.createdAt)}${u.hasPassword ? "" : ", no password yet"}`} />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr] xl:items-start">
        <div className="grid gap-6">
          <section className="card p-5"><h2 className="mb-2 text-xl">Orders</h2>{os.length ? <ul className="divide-y divide-line">{os.map((o) => <li key={o.id}><Link href={`/admin/orders/${o.number}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 hover:underline"><span className="flex-1"><strong className="num">{o.number}</strong><span className="block text-muted">{dayTime(o.createdAt)}</span></span><OrderChip s={o.status} /><strong className="num">{rupees(o.totalPaise)}</strong></Link></li>)}</ul> : <p className="text-muted">No orders yet.</p>}</section>
          <section className="card p-5"><h2 className="mb-2 text-xl">Owns</h2>{gs.length ? <ul className="divide-y divide-line">{gs.map(({ g, name }) => <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><strong>{name}</strong><span className="text-muted">{g.status === "revoked" ? "Ended by you" : expiryText(g.endsAt)}</span></li>)}</ul> : <p className="text-muted">Nothing yet.</p>}</section>
          {ts.length > 0 && <section className="card p-5"><h2 className="mb-2 text-xl">Support</h2><ul className="grid gap-1.5">{ts.map((t) => <li key={t.id}><Link className="link" href={`/admin/tickets/${t.number}`}>{t.subject}</Link> <span className="text-muted">{t.status}, {day(t.updatedAt)}</span></li>)}</ul></section>}
        </div>
        {u.status !== "deleted" && <div className="grid gap-6">
          <section className="card p-5"><h2 className="text-xl">Store credit: <span className="num">{rupees(balance)}</span></h2>
            <ActionForm action={updateCustomer} resetOnOk className="mt-3 grid gap-3"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="do" value="credit" /><div className="grid gap-3 sm:grid-cols-[8rem_1fr]"><Field name="amount" label="Amount (₹)" inputMode="text" placeholder="100 or -50" /><Field name="reason" label="Reason" maxLength={180} hint="The customer sees this." /></div><Submit className="btn btn-brand justify-self-start">Change credit</Submit></ActionForm>
            {credit.length > 0 && <ul className="mt-4 grid gap-1.5 border-t border-line pt-4">{credit.map((c) => <li key={c.id} className="flex justify-between gap-3"><span>{c.reason}<span className="block text-muted">{day(c.createdAt)}</span></span><strong className="num">{c.amountPaise > 0 && "+"}{rupees(c.amountPaise)}</strong></li>)}</ul>}</section>
          {u.id === me.id ? <p className="card p-5 text-muted">This is you. Change your own details in <Link className="link" href="/account/profile">your account</Link>.</p> : <>
            <section className="card p-5"><h2 className="mb-3 text-xl">Details</h2><ActionForm action={updateCustomer} className="grid gap-3"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="do" value="email" /><Field name="name" label="Name" defaultValue={u.name} /><Field name="email" label="Email" type="email" defaultValue={u.email} hint="Check who is asking before you change this. It signs them out." /><Submit className="btn btn-brand justify-self-start">Save</Submit></ActionForm></section>
            {u.role === "customer" && u.status === "active" && <section className="card p-5"><h2 className="text-xl">Cannot sign in?</h2><p className="mb-4 mt-1 text-muted">Make a link and send it to them. They choose a new password with it.</p><PasswordLink id={u.id} name={u.name.split(" ")[0]!} phone={dialable(u.phone)} store={(await getSettings()).storeName} /></section>}
            <section className="card p-5"><h2 className="mb-3 text-xl">Access</h2>
              <ActionForm action={updateCustomer} confirm={`Change what ${u.name} can do?`} className="mb-4 grid gap-3"><input type="hidden" name="id" value={u.id} /><input type="hidden" name="do" value="role" /><Field name="role" label="Role" as="select" defaultValue={u.role} hint="Staff handle orders, key stock, support and reviews. Administrators can do everything."><option value="customer">Customer</option><option value="staff">Staff</option><option value="admin">Administrator</option></Field><Submit className="btn btn-brand justify-self-start">Change role</Submit></ActionForm>
              <div className="flex flex-wrap gap-2 border-t border-line pt-4">{u.status === "suspended" ? <Do what="restore" label="Restore account" ask={`Let ${u.name} sign in again?`} /> : <Do what="suspend" label="Suspend account" bad ask={`Suspend ${u.name}? They are signed out and cannot sign in.`} />}{u.totpEnabledAt && <Do what="reset2fa" label="Reset 2-step sign-in" ask="Turn off 2-step sign-in for this person? Check who is asking first." />}</div></section></>}
        </div>}
      </div>
    </>
  );
}
