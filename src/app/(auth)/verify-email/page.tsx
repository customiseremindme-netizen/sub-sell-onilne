import type { Metadata } from "next";
import Link from "@/components/Link";
import { confirmEmail } from "@/actions/auth";
import { ActionForm, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = { title: "Confirm your email" };
/** Needs a click, because some mail scanners open every link and would use the token up. */
export default async function VerifyEmail({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return (
    <AuthCard title="Confirm your email" intro="One click and you are done." foot={<Link className="link" href="/account">Go to my account</Link>}>
      <ActionForm action={confirmEmail}><input type="hidden" name="token" value={(await searchParams).token ?? ""} /><Submit className="btn btn-gold !min-h-12 w-full text-lg">Confirm my email</Submit></ActionForm>
    </AuthCard>
  );
}
