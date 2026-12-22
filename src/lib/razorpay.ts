import { createHmac } from "node:crypto";
import { safeEqual } from "./crypto";
import { RAZORPAY } from "./env";

export type RzpPayment = { id: string; order_id: string; amount: number; currency: string; status: string };

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch("https://api.razorpay.com/v1" + path, {
    method,
    headers: {
      authorization: "Basic " + Buffer.from(`${RAZORPAY.keyId}:${RAZORPAY.keySecret}`).toString("base64"),
      "content-type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { description?: string } };
  if (!res.ok) throw new Error(`Razorpay: ${json.error?.description || res.status}`);
  return json as T;
}

export const createRzpOrder = (amount: number, receipt: string) =>
  call<{ id: string }>("POST", "/orders", { amount, currency: "INR", receipt, payment_capture: 1 });

export const fetchRzpPayment = (id: string) => call<RzpPayment>("GET", `/payments/${encodeURIComponent(id)}`);

export const fetchRzpOrderPayments = async (orderId: string) =>
  (await call<{ items: RzpPayment[] }>("GET", `/orders/${encodeURIComponent(orderId)}/payments`)).items;

export const refundRzp = (paymentId: string, amount: number, receipt: string) =>
  call<{ id: string; status: string }>("POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, receipt });

const hmac = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

/** Proves the browser's "payment succeeded" message really came from Razorpay. */
export const validCheckoutSignature = (orderId: string, paymentId: string, sig: string) =>
  Boolean(RAZORPAY.keySecret) && safeEqual(hmac(RAZORPAY.keySecret, `${orderId}|${paymentId}`), sig);

export const validWebhookSignature = (rawBody: string, sig: string) =>
  Boolean(RAZORPAY.webhookSecret) && safeEqual(hmac(RAZORPAY.webhookSecret, rawBody), sig);
