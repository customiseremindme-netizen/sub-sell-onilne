"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { confirmTotp } from "@/actions/account";
import { ActionForm, Field, Submit } from "./ActionForm";
import { Copy } from "./Copy";

export function TotpSetup({ qr, secret }: { qr: string; secret: string }) {
  const [codes, setCodes] = useState<string[] | null>(null);
  const router = useRouter();
  if (codes) return (
    <div className="pop"><h3 className="text-lg">Save these recovery codes</h3><p className="mt-1 text-muted">Each one signs you in once if you lose your phone. We cannot show them again.</p>
      <ul className="num my-4 grid grid-cols-2 gap-2 rounded-xl bg-tint p-4 text-lg font-semibold">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="flex gap-2"><Copy text={codes.join("\n")} label="Copy all" /><button type="button" className="btn btn-gold btn-sm" onClick={() => router.refresh()}>I have saved them</button></div></div>
  );
  return (
    <div className="grid gap-5 sm:grid-cols-[11rem_1fr]">
      <img src={qr} alt="QR code for your authenticator app" className="w-44 rounded-xl bg-white p-2" />
      <div><p>Scan this with Google Authenticator, Authy or any similar app. Cannot scan? Type this in:</p><p className="my-2 flex flex-wrap items-center gap-2"><code className="break-all font-semibold">{secret}</code><Copy text={secret} /></p>
        <ActionForm action={confirmTotp} hideMessage onOk={(s) => setCodes(s.data?.codes as string[])} className="mt-3 grid gap-3"><Field name="code" label="6-digit code from the app" inputMode="numeric" autoComplete="one-time-code" maxLength={7} className="!w-40" /><Submit className="btn btn-gold justify-self-start">Turn on</Submit></ActionForm></div>
    </div>
  );
}
