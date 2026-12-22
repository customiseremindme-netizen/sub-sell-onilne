import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "@/components/Link";
import { redirect } from "next/navigation";
import { register } from "@/actions/auth";
import { ActionForm, Check, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { Honeypot } from "@/components/ui";
import { getUser, safeNext } from "@/lib/auth";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Create an account" };

export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const q = await searchParams;
  if (await getUser()) redirect(safeNext(q.next));
  const [s, jar] = await Promise.all([getSettings(), cookies()]);
  return (
    <AuthCard title="Create an account" intro="Your purchases, keys and downloads stay here, ready whenever you need them." foot={<>Already have one? <Link className="link" href={`/login${q.next ? `?next=${encodeURIComponent(safeNext(q.next))}` : ""}`}>Sign in</Link></>}>
      <ActionForm action={register} className="grid gap-4">
        <Honeypot />
        {q.next && <input type="hidden" name="next" value={safeNext(q.next)} />}
        <Field name="name" label="Full name" autoComplete="name" required />
        <Field name="email" label="Email" type="email" autoComplete="email" required />
        <Field name="password" label="Password" type="password" autoComplete="new-password" required hint="At least 10 characters. A few unrelated words work well." />
        {s.referralEnabled && <Field name="referral" label="Referral code (optional)" defaultValue={jar.get("ref")?.value} maxLength={16} autoComplete="off" hint={`A friend's code takes ${s.referralDiscountPercent}% off your first order.`} />}
        <Check name="terms">I accept the <Link href="/legal/terms" target="_blank" className="link">terms</Link> and <Link href="/legal/privacy" target="_blank" className="link">privacy policy</Link>.</Check>
        <Submit className="btn btn-gold !min-h-12 text-lg" busy="Creating your account…">Create account</Submit>
      </ActionForm>
    </AuthCard>
  );
}
