"use client";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useRef, useState, useTransition } from "react";
import { Field } from "./ActionForm";

export function CreditToggle({ on, label }: { on: boolean; label: string }) {
  const router = useRouter();
  const [busy, go] = useTransition();
  return (
    <label className={`flex items-start gap-3 ${busy ? "opacity-60" : ""}`}><input type="checkbox" checked={on} disabled={busy} onChange={(e) => { const v = e.target.checked; go(() => router.replace(v ? "/checkout?credit=1" : "/checkout", { scroll: false })); }} className="mt-1 size-5 accent-[var(--brand)]" /><span>{label}</span></label>
  );
}

/** The number a plan goes on. It can differ from the buyer's own, so copying it is one tap rather than automatic. */
export function NumberField({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const copy = () => {
    const input = box.current?.querySelector("input"), mine = input?.form?.elements.namedItem("phone");
    if (input && mine instanceof HTMLInputElement) { input.value = mine.value; input.focus(); }
  };
  return (
    <div ref={box} className="grid gap-1.5">
      <Field name={name} label={label} type="tel" inputMode="tel" defaultValue={defaultValue} maxLength={16} autoComplete="off" required />
      <button type="button" onClick={copy} className="link justify-self-start">Use my mobile number from above</button>
    </div>
  );
}

type Rzp = { open(): void; on(e: string, cb: (r: { error?: { description?: string } }) => void): void };

export function RazorpayButton({ keyId, orderId, number, amount, store, buyer, label, nonce }: { keyId: string; orderId: string; number: string; amount: number; store: string; buyer: { name: string; email: string; contact: string }; label: string; nonce?: string }) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<"idle" | "checking" | "error">("idle");
  const [error, setError] = useState("");
  const pay = () => {
    const Ctor = (window as unknown as { Razorpay?: new (o: object) => Rzp }).Razorpay;
    if (!Ctor) return;
    setState("idle");
    const r = new Ctor({
      key: keyId, order_id: orderId, amount, currency: "INR", name: store, description: `Order ${number}`, prefill: buyer, theme: { color: "#4b1d7a" }, retry: { enabled: true },
      handler: async (res: object) => {
        setState("checking");
        // Even if this call fails, the webhook or the background check completes the order.
        await fetch("/api/payments/razorpay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(res) }).catch(() => null);
        window.location.assign(`/account/orders/${number}?new=1`);
      },
    });
    r.on("payment.failed", (x) => { setState("error"); setError(x.error?.description || "The payment did not go through. You can try again."); });
    r.open();
  };
  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" nonce={nonce} onReady={() => setReady(true)} onError={() => { setState("error"); setError("The payment window could not load. Check your connection and refresh this page."); }} />
      <button type="button" onClick={pay} disabled={!ready || state === "checking"} className="btn btn-gold !min-h-13 w-full text-lg">{state === "checking" ? "Confirming your payment…" : ready ? label : "Loading payment…"}</button>
      {state === "error" && <p role="alert" className="mt-3 rounded-xl bg-bad-bg px-4 py-3 text-bad">{error}</p>}
    </>
  );
}
