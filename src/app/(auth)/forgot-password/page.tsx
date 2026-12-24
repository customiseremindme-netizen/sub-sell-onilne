import type { Metadata } from "next";
import Link from "@/components/Link";
import { requestReset } from "@/actions/auth";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { AuthCard } from "@/components/AuthCard";
import { whatsappLink } from "@/components/Shell";
import { emailWorks } from "@/lib/connect";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Reset your password" };
export default async function Forgot() {
  const [s, mail] = await Promise.all([getSettings(), emailWorks()]);
  const foot = <Link className="link" href="/login">Back to sign in</Link>;
  if (!mail) {
    const chat = whatsappLink(s, "Hi, I cannot sign in to my account. Please send me a link to choose a new password.");
    return (
      <AuthCard title="Reset your password" intro="Message us from the mobile number or email address you used to buy. We check that it is you and send you a link to choose a new password." foot={foot}>
        {chat ? <a href={chat} target="_blank" rel="noopener" className="btn btn-gold !min-h-12 w-full text-lg">Message us on WhatsApp</a> : <Link href="/support?topic=account" className="btn btn-gold !min-h-12 w-full text-lg">Write to us</Link>}
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset your password" intro="Enter your email and we will send you a link that works for 30 minutes." foot={foot}>
      <ActionForm action={requestReset} className="grid gap-4"><Field name="email" label="Email" type="email" autoComplete="username" autoFocus required /><Submit className="btn btn-gold !min-h-12 text-lg">Send the link</Submit></ActionForm>
    </AuthCard>
  );
}
