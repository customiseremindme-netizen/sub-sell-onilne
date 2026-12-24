import type { Metadata } from "next";
import { changeEmail, deleteAccount, updateProfile } from "@/actions/account";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import Link from "@/components/Link";
import { requireUser } from "@/lib/auth";
import { smtp } from "@/lib/connect";

export const metadata: Metadata = { title: "Profile" };
export default async function Profile() {
  const u = await requireUser("/account/profile"), mail = (await smtp()).ready;
  return (
    <div className="grid max-w-2xl gap-6">
      <h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Profile</h1>
      <ActionForm action={updateProfile} className="card grid gap-4 p-5">
        <Field name="name" label="Full name" defaultValue={u.name} autoComplete="name" />
        <Field name="phone" label="Mobile number (optional)" type="tel" defaultValue={u.phone ?? ""} autoComplete="tel" />
        <Submit className="btn btn-gold justify-self-start">Save</Submit>
      </ActionForm>
      <section id="email" className="card scroll-mt-20 p-5"><h2 className="text-xl">Sign-in email</h2><p className="mt-1 wrap-anywhere">{u.email}</p>
        {!u.hasPassword ? <p className="mt-2 text-muted">To change it, <Link className="link" href="/account/security">choose a password</Link> first.</p>
          : !mail && u.role !== "admin" ? <p className="mt-2 text-muted">To change it, <Link className="link" href="/support">contact support</Link>.</p>
          : <details className="mt-2"><summary className="link inline-block">Change it</summary><ActionForm action={changeEmail} resetOnOk className="mt-3 grid max-w-sm gap-4">
              <Field name="email" label="New email address" type="email" autoComplete="off" /><Field name="current" label="Your password" type="password" autoComplete="current-password" />
              {!mail && u.totpEnabledAt && <Field name="code" label="6-digit code from your authenticator app" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />}
              <p className="text-muted">{mail ? "We send a link to the new address. Your email changes when you open it." : "Your shop cannot send emails yet, so this changes at once. Check the spelling twice."}</p>
              <Submit className="btn btn-gold justify-self-start">{mail ? "Send the link" : "Change my email"}</Submit></ActionForm></details>}
      </section>
      <section className="card p-5"><h2 className="text-xl">Your data</h2><p className="mt-1 text-muted">Download a copy of everything we hold about you.</p><a href="/api/account/export" className="btn btn-line mt-3">Download my data</a></section>
      <details className="card p-5"><summary className="fold text-xl font-bold">Delete my account</summary>
        <p className="mt-3 text-muted">Your name, email and phone number are removed, and you lose access to your library, active plans and store credit. We keep invoices because tax law requires it. This cannot be undone.</p>
        <ActionForm action={deleteAccount} confirm="Delete your account for good? You will lose access to everything you bought." className="mt-4 grid gap-3"><Field name="current" label="Your password" type="password" autoComplete="current-password" /><Submit className="btn btn-bad justify-self-start">Delete my account</Submit></ActionForm>
      </details>
    </div>
  );
}
