import { setFirstPassword } from "@/actions/account";
import { ActionForm, Field, Submit } from "./ActionForm";

/** Shown to people who bought without an account, so they can get back to their order from any device. */
export function SetPassword({ email }: { email: string }) {
  return (
    <section className="card border-brand p-5">
      <h2 className="text-xl">Choose a password to keep this safe</h2>
      <p className="mt-1 text-muted">You can then open your plans on any phone or computer with <strong className="text-ink">{email}</strong>. Until you do, only this browser can.</p>
      <ActionForm action={setFirstPassword} className="mt-3 grid gap-3 sm:flex sm:items-end">
        <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
        <Field name="password" label="New password, 10 characters or more" type="password" autoComplete="new-password" wrap="sm:w-80" />
        <Submit className="btn btn-gold" busy="Saving…">Save password</Submit>
      </ActionForm>
    </section>
  );
}
