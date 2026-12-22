import type { Metadata } from "next";
import { resetPassword } from "@/actions/auth";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = { title: "Choose a new password" };
export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return (
    <AuthCard title="Choose a new password" intro="You will be signed out everywhere else.">
      <ActionForm action={resetPassword} className="grid gap-4"><input type="hidden" name="token" value={(await searchParams).token ?? ""} /><Field name="password" label="New password" type="password" autoComplete="new-password" autoFocus required hint="At least 10 characters." /><Submit className="btn btn-gold !min-h-12 text-lg">Save password</Submit></ActionForm>
    </AuthCard>
  );
}
