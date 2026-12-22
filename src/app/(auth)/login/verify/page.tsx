import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifyMfa } from "@/actions/auth";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { getPendingMfa, safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Enter your code" };

export default async function Verify({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!(await getPendingMfa())) redirect("/login");
  return (
    <AuthCard title="Enter your code" intro="Open your authenticator app and type the 6-digit code. No phone? Use one of your recovery codes.">
      <ActionForm action={verifyMfa} className="grid gap-4">
        <input type="hidden" name="next" value={safeNext((await searchParams).next, "/account")} />
        <Field name="code" label="Code" autoComplete="one-time-code" autoFocus maxLength={12} className="num text-xl tracking-widest" />
        <Submit className="btn btn-gold !min-h-12 text-lg">Continue</Submit>
      </ActionForm>
    </AuthCard>
  );
}
