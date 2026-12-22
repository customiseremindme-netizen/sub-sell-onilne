import type { Metadata } from "next";
import { deleteAccount, updateProfile } from "@/actions/account";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Profile" };
export default async function Profile() {
  const u = await requireUser("/account/profile");
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Profile</h1>
      <ActionForm action={updateProfile} className="card grid gap-4 p-5">
        <Field name="name" label="Full name" defaultValue={u.name} autoComplete="name" />
        <Field name="phone" label="Mobile number (optional)" type="tel" defaultValue={u.phone ?? ""} autoComplete="tel" />
        <p><span className="label">Email</span>{u.email}<span className="block text-muted">To change your email, contact support so we can check it is you.</span></p>
        <Submit className="btn btn-gold justify-self-start">Save</Submit>
      </ActionForm>
      <section className="card p-5"><h2 className="text-xl">Your data</h2><p className="mt-1 text-muted">Download a copy of everything we hold about you.</p><a href="/api/account/export" className="btn btn-line mt-3">Download my data</a></section>
      <details className="card p-5"><summary className="fold text-xl font-bold">Delete my account</summary>
        <p className="mt-3 text-muted">Your name, email and phone number are removed, and you lose access to your library, active plans and store credit. We keep invoices because tax law requires it. This cannot be undone.</p>
        <ActionForm action={deleteAccount} confirm="Delete your account for good? You will lose access to everything you bought." className="mt-4 grid gap-3"><Field name="current" label="Your password" type="password" autoComplete="current-password" /><Submit className="btn btn-bad justify-self-start">Delete my account</Submit></ActionForm>
      </details>
    </div>
  );
}
