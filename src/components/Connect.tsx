"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { addDevice, connectEmail, connectRazorpay, disconnect, newWebhookSecret, removeDevice, testAlert } from "@/actions/connect";
import { MAIL_HOSTS, MAIL_PORTS, type MailHost } from "@/lib/mailhosts";
import type { FormAction, FormState } from "@/lib/form";
import { ActionForm, Field, Submit } from "./ActionForm";
import { Copy } from "./Copy";

const Password = () => <Field name="current" label="Your password for this shop" type="password" autoComplete="current-password" wrap="max-w-sm" />;
const More = ({ title, children }: { title: string; children: ReactNode }) => <details className="group"><summary className="link inline-block">{title}</summary><div className="mt-3">{children}</div></details>;
const Off = ({ what, name }: { what: "razorpay" | "smtp"; name: string }) => (
  <More title={`Disconnect ${name}`}><ActionForm action={disconnect} className="grid gap-3"><input type="hidden" name="what" value={what} /><Password /><Submit className="btn btn-bad justify-self-start">Disconnect</Submit></ActionForm></More>
);

/** Hands the result to `keep` as well. The page redraws when something is connected, and that replaces the form that was sent. */
const keeping = (action: FormAction, keep: (s: NonNullable<FormState>) => void): FormAction => async (prev, fd) => { const r = await action(prev, fd); if (r?.ok) keep(r); return r; };

/** The secret exists on this screen once. After that it is only kept encrypted. */
function Webhook({ secret, url, onDone }: { secret: string; url: string; onDone: () => void }) {
  const code = (text: string) => <span className="mt-1.5 flex flex-wrap items-center gap-2"><code className="break-all rounded bg-surface px-2 py-1">{text}</code><Copy text={text} label="Copy" /></span>;
  return (
    <div className="pop rounded-xl bg-tint p-5"><h4 className="text-lg font-bold">Last step, in Razorpay</h4>
      <p className="mt-1">This lets Razorpay tell your shop about every payment, even when a customer closes the page too early.</p>
      <ol className="my-4 grid list-decimal gap-3 pl-5">
        <li>In Razorpay, open <strong>Account &amp; Settings</strong>, then <strong>Webhooks</strong>, and add a new webhook.</li>
        <li>Paste this as the webhook URL:{code(url)}</li>
        <li>Paste this as the secret. It is shown only now:{code(secret)}</li>
        <li>Tick <strong>payment.captured</strong>, <strong>order.paid</strong>, <strong>refund.processed</strong> and <strong>refund.failed</strong>, then save.</li>
      </ol>
      <button type="button" className="btn btn-gold" onClick={onDone}>I have added it</button>
    </div>
  );
}

export function RazorpayForm({ keyId, saved, url }: { keyId: string; saved: boolean; url: string }) {
  const [secret, setSecret] = useState("");
  const router = useRouter();
  const show = (s: NonNullable<FormState>) => { if (s.data?.webhookSecret) setSecret(String(s.data.webhookSecret)); };
  if (secret) return <Webhook secret={secret} url={url} onDone={() => { setSecret(""); router.refresh(); }} />;
  const form = (
    <ActionForm action={keeping(connectRazorpay, show)} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2"><Field name="keyId" label="Key ID" placeholder="rzp_live_…" autoComplete="off" spellCheck={false} /><Field name="keySecret" label="Key Secret" type="password" autoComplete="new-password" /></div>
      <Password /><Submit className="btn btn-gold justify-self-start" busy="Asking Razorpay…">{saved ? "Change keys" : "Connect Razorpay"}</Submit>
    </ActionForm>
  );
  if (!keyId) return <><p className="mb-4 text-muted">In Razorpay, open <strong className="text-ink">Account &amp; Settings</strong>, then <strong className="text-ink">API keys</strong>, and generate a key. Copy both parts here straight away, because Razorpay shows the secret only once.</p>{form}</>;
  return (
    <div className="grid gap-2">
      <More title={saved ? "Use other keys" : "Connect from here instead"}>{form}</More>
      {saved && <><More title="Add the webhook again"><p className="mb-3 text-muted">This makes a new secret. The old one stops working, so change it in Razorpay too.</p><ActionForm action={keeping(newWebhookSecret, show)} hideMessage className="grid gap-3"><Password /><Submit className="btn btn-line justify-self-start">Show me the steps</Submit></ActionForm></More><Off what="razorpay" name="Razorpay" /></>}
    </div>
  );
}

export function EmailForm({ ready, saved }: { ready: boolean; saved: boolean }) {
  const [p, setP] = useState<MailHost>("hostinger"), [told, setTold] = useState("");
  const m = MAIL_HOSTS[p], other = p === "other";
  const form = (
    <ActionForm action={async (prev, fd) => { const r = await keeping(connectEmail, (s) => setTold(s.message ?? ""))(prev, fd); return r?.ok ? null : r; }} className="grid gap-4">
      <Field name="provider" label="Who provides your email?" as="select" value={p} onChange={(e) => setP(e.target.value as MailHost)} wrap="max-w-sm">{Object.entries(MAIL_HOSTS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</Field>
      {other && <div className="grid gap-4 sm:grid-cols-3"><Field name="host" label="Server name" placeholder="smtp.example.com" autoComplete="off" wrap="sm:col-span-2" /><Field name="port" label="Port" as="select" defaultValue="465">{MAIL_PORTS.map((x) => <option key={x}>{x}</option>)}</Field></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field key={p} name="user" label={other ? "Sign-in name" : "Email address"} type={other ? "text" : "email"} autoComplete="off" placeholder={other ? "" : p === "gmail" ? "yourshop@gmail.com" : "support@yourshop.in"} />
        <Field name="pass" label={m.password} type="password" autoComplete="new-password" hint={m.hint} />
        {other && <Field name="from" label="Send from this address" type="email" autoComplete="off" />}
      </div>
      <Password /><Submit className="btn btn-gold justify-self-start" busy="Sending a test email…">{ready ? "Change email account" : "Connect and send a test"}</Submit>
    </ActionForm>
  );
  return ready ? <div className="grid gap-2">{told && <p role="status" className="pop rounded-xl bg-good-bg px-4 py-3 text-good">{told}</p>}<More title={saved ? "Use another email account" : "Connect from here instead"}>{form}</More>{saved && <Off what="smtp" name="email" />}</div> : form;
}

// ---- Alerts on this phone or computer --------------------------------------------------------------

const hash = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
type State = "checking" | "iphone" | "unsupported" | "blocked" | "off" | "busy" | { on: string };

export function PhoneAlerts({ publicKey, known }: { publicKey: string; known: string[] }) {
  const [state, setState] = useState<State>("checking"), [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  useEffect(() => {
    let live = true;
    (async (): Promise<State> => {
      const n = navigator as Navigator & { standalone?: boolean };
      const apple = /iPhone|iPad|iPod/.test(n.userAgent) || (n.platform === "MacIntel" && n.maxTouchPoints > 1);
      if (!("serviceWorker" in n && "PushManager" in window && "Notification" in window)) return apple && !n.standalone ? "iphone" : "unsupported";
      if (Notification.permission === "denied") return "blocked";
      const sub = await (await n.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
      const id = sub ? await hash(sub.endpoint) : "";
      return known.includes(id) ? { on: id } : "off";
    })().catch((): State => "unsupported").then((s) => live && setState(s));
    return () => { live = false; };
  }, [known]);

  const turnOn = async () => {
    setNote(null); setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") { setState(Notification.permission === "denied" ? "blocked" : "off"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      await (await reg.pushManager.getSubscription())?.unsubscribe(); // an old one may belong to old signing keys
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }), j = sub.toJSON();
      const r = await addDevice({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" });
      setNote({ ok: Boolean(r?.ok), text: r?.message ?? r?.error ?? "" });
      setState(r?.ok ? { on: await hash(sub.endpoint) } : "off");
      if (r?.ok) router.refresh(); else await sub.unsubscribe();
    } catch { setState("off"); setNote({ ok: false, text: "This browser could not turn alerts on. Close private browsing if it is open, or try another browser." }); }
  };
  const on = typeof state === "object" ? state.on : "";
  return (
    <div className="grid gap-3">
      {state === "checking" ? <p className="text-muted">Checking this device…</p>
        : on ? <><p>On for this device. New orders, payments to check and customer messages appear here, even when this page is closed.</p>
          <div className="flex flex-wrap gap-2"><ActionForm action={testAlert}><input type="hidden" name="id" value={on} /><Submit className="btn btn-line btn-sm" busy="Sending…">Send a test alert</Submit></ActionForm>
            <ActionForm action={removeDevice} hideMessage onOk={() => { setState("off"); setNote(null); void navigator.serviceWorker.getRegistration("/").then(async (r) => (await r?.pushManager.getSubscription())?.unsubscribe()); }}><input type="hidden" name="id" value={on} /><Submit className="btn btn-sm text-muted hover:bg-tint" busy="…">Turn off</Submit></ActionForm></div></>
        : state === "iphone" ? <><p>On an iPhone, add this page to your Home Screen first:</p><ol className="grid list-decimal gap-1 pl-5"><li>Open this page in Safari and tap the Share button.</li><li>Choose <strong>Add to Home Screen</strong>.</li><li>Open it from the new icon, sign in and turn on alerts here.</li></ol></>
        : state === "blocked" ? <p>Alerts are blocked for this site. Allow notifications in your browser&apos;s site settings, then reload this page.</p>
        : state === "unsupported" ? <p>This browser cannot show alerts. Open this page in Chrome, Edge, Firefox or Safari.</p>
        : <><p>Get a message on this phone or computer when someone orders, pays by UPI or writes to you.</p><button type="button" onClick={turnOn} disabled={state === "busy"} className="btn btn-gold justify-self-start">{state === "busy" ? "Turning on…" : "Turn on alerts here"}</button></>}
      {note?.text && <p role="status" className={`pop rounded-xl px-4 py-3 ${note.ok ? "bg-good-bg text-good" : "bg-bad-bg text-bad"}`}>{note.text}</p>}
    </div>
  );
}
