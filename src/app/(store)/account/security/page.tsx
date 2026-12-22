import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { changePassword, disableTotp, revokeSessions, startTotp } from "@/actions/account";
import { ActionForm, Field, Submit } from "@/components/ActionForm";
import { SetPassword } from "@/components/SetPassword";
import { TotpSetup } from "@/components/TotpSetup";
import { Chip, Notice } from "@/components/ui";
import { db, sessions } from "@/db";
import { currentSessionId, requireUser } from "@/lib/auth";
import { decrypt } from "@/lib/crypto";
import { dayTime } from "@/lib/format";
import { getSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Security" };
const device = (ua: string | null) => {
  const s = ua || "";
  const b = /Edg\//.test(s) ? "Edge" : /OPR\//.test(s) ? "Opera" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : "Browser";
  const o = /Android/.test(s) ? "Android" : /iPhone|iPad/.test(s) ? "iPhone or iPad" : /Windows/.test(s) ? "Windows" : /Mac OS/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "unknown device";
  return `${b} on ${o}`;
};

export default async function Security({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  const u = await requireUser("/account/security");
  const [me, list, s, q] = await Promise.all([currentSessionId(), db.select().from(sessions).where(eq(sessions.userId, u.id)).orderBy(desc(sessions.lastSeenAt)), getSettings(), searchParams]);
  const secret = !u.totpEnabledAt && u.totpSecretEnc ? decrypt(u.totpSecretEnc) : null;
  const qr = secret ? await QRCode.toDataURL(`otpauth://totp/${encodeURIComponent(s.storeName)}:${encodeURIComponent(u.email)}?secret=${secret}&issuer=${encodeURIComponent(s.storeName)}`, { margin: 1, width: 352 }) : "";
  return (
    <div className="grid max-w-3xl gap-6">
      <h1 className="text-[clamp(1.8rem,4vw,2.5rem)]">Security</h1>
      {q.setup && !u.totpEnabledAt && <Notice tone="warn">Turn on 2-step sign-in to open the admin area. It protects every customer's data.</Notice>}
      {!u.hasPassword ? <SetPassword email={u.email} /> : <>
      <section className="card p-5"><div className="mb-3 flex items-center gap-3"><h2 className="text-xl">2-step sign-in</h2><Chip tone={u.totpEnabledAt ? "good" : "plain"}>{u.totpEnabledAt ? "On" : "Off"}</Chip></div>
        {u.totpEnabledAt ? <details><summary className="link inline-block">Turn off</summary><ActionForm action={disableTotp} className="mt-3 grid max-w-sm gap-3"><Field name="current" label="Your password" type="password" autoComplete="current-password" /><Submit className="btn btn-bad justify-self-start">Turn off 2-step sign-in</Submit></ActionForm></details>
          : secret ? <TotpSetup qr={qr} secret={secret} />
          : <><p className="mb-4 text-muted">Ask for a code from your phone as well as your password. Even someone who knows your password cannot get in.</p><ActionForm action={startTotp} className="grid max-w-sm gap-3"><Field name="current" label="Your password" type="password" autoComplete="current-password" /><Submit className="btn btn-gold justify-self-start">Set it up</Submit></ActionForm></>}
      </section>
      <section className="card p-5"><h2 className="mb-3 text-xl">Change password</h2><ActionForm action={changePassword} resetOnOk className="grid max-w-sm gap-4"><input type="hidden" name="username" autoComplete="username" value={u.email} readOnly /><Field name="current" label="Current password" type="password" autoComplete="current-password" /><Field name="password" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." /><Submit className="btn btn-gold justify-self-start">Change password</Submit></ActionForm></section></>}
      <section className="card p-5"><h2 className="mb-1 text-xl">Where you are signed in</h2>
        <ul className="divide-y divide-line">{list.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><strong>{device(x.userAgent)}</strong>{x.id === me && <> <Chip tone="good">This device</Chip></>}<span className="block text-muted">Last active {dayTime(x.lastSeenAt)}, from {x.ip}</span></span>{x.id !== me && <ActionForm action={revokeSessions} hideMessage><input type="hidden" name="id" value={x.id} /><Submit className="btn btn-line btn-sm" busy="…">Sign out</Submit></ActionForm>}</li>)}</ul>
        {list.length > 1 && <ActionForm action={revokeSessions} className="mt-3"><Submit className="btn btn-line">Sign out everywhere else</Submit></ActionForm>}</section>
    </div>
  );
}
