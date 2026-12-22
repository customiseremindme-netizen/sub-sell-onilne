import type { Metadata } from "next";
import Link from "@/components/Link";
import { requestReset } from "@/actions/auth";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";

export const metadata: Metadata = { title: "Reset your password" };
export default function Forgot() {
  return (
    <AuthCard title="Reset your password" intro="Enter your email and we will send you a link that works for 30 minutes." foot={<Link className="link" href="/login">Back to sign in</Link>}>
      <ActionForm action={requestReset} className="grid gap-4"><Field name="email" label="Email" type="email" autoComplete="username" autoFocus required /><Submit className="btn btn-gold !min-h-12 text-lg">Send the link</Submit></ActionForm>
    </AuthCard>
  );
}
