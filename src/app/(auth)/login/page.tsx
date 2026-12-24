import type { Metadata } from "next";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { login } from "@/actions/auth";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { Notice } from "@/components/ui";
import { getUser, safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const q = await searchParams;
  if (await getUser()) redirect(safeNext(q.next));
  const next = q.next ? `?next=${encodeURIComponent(safeNext(q.next))}` : "";
  return (
    <AuthCard title="Sign in" foot={<>New here? <Link className="link" href={`/register${next}`}>Create an account</Link></>}>
      {q.reset && <div className="mb-4"><Notice tone="good">Your password is changed. Sign in with the new one.</Notice></div>}
      <ActionForm action={login} className="grid gap-4">
        {q.next && <input type="hidden" name="next" value={safeNext(q.next)} />}
        <Field name="email" label="Email" type="email" autoComplete="username" required autoFocus />
        <Field name="password" label="Password" type="password" autoComplete="current-password" required />
        <Submit className="btn btn-gold !min-h-12 text-lg" busy="Signing in…">Sign in</Submit>
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1"><Link className="link" href="/forgot-password">Forgot your password?</Link><Link className="link" href="/track">Find an order</Link></p>
      </ActionForm>
    </AuthCard>
  );
}
