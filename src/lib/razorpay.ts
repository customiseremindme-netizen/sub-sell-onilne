import { createHmac } from "node:crypto";
import { razorpay } from "./connect";
import { safeEqual } from "./crypto";

export type RzpPayment = { id: string; order_id: string; amount: number; currency: string; status: string };
type Keys = { keyId: string; keySecret: string };
class RzpError extends Error { constructor(message: string, public status?: number) { super(`Razorpay: ${message}`); } }

async function call<T>(method: string, path: string, body?: unknown, keys?: Keys): Promise<T> {
  const k = keys ?? (await razorpay());
  const res = await fetch("https://api.razorpay.com/v1" + path, {
    method,
    headers: { authorization: "Basic " + Buffer.from(`${k.keyId}:${k.keySecret}`).toString("base64"), "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
  if (!res.ok) throw new RzpError(json.error?.description || String(res.status), res.status);
  return json as T;
}

/** Asks Razorpay whether a pair of keys works, before it is saved. Returns the problem in plain words, or null. */
export async function checkRzpKeys(keys: Keys) {
  try { await call("GET", "/orders?count=1", undefined, keys); return null; } catch (e) {
    if (!(e instanceof RzpError)) return "We could not reach Razorpay. Please try again in a minute.";
    return e.status === 401 ? "Razorpay did not accept these keys. Copy the Key ID and the Key Secret again, from the same key." : `Razorpay answered: ${e.message.slice(10, 200)}`;
  }
}

export const createRzpOrder = (amount: number, receipt: string) =>
  call<{ id: string }>("POST", "/orders", { amount, currency: "INR", receipt, payment_capture: 1 });

export const fetchRzpPayment = (id: string) => call<RzpPayment>("GET", `/payments/${encodeURIComponent(id)}`);

export const fetchRzpOrderPayments = async (orderId: string) =>
  (await call<{ items: RzpPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`)).items;

export const refundRzp = (paymentId: string, amount: number, receipt: string) =>
  call<{ id: string; status: string }>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, receipt });

export const signedBy = (secret: string, data: string, sig: string) =>
  Boolean(secret) && safeEqual(createHmac("sha256", secret).update(data).digest("hex"), sig);

/** Proves the browser's "payment succeeded" message really came from Razorpay. */
export const validCheckoutSignature = async (orderId: string, paymentId: string, sig: string) =>
  signedBy((await razorpay()).keySecret, `${orderId}|${paymentId}`, sig);

export const validWebhookSignature = async (rawBody: string, sig: string) => signedBy((await razorpay()).webhookSecret, rawBody, sig);
