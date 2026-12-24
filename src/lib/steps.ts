import type { Fulfilment, OrderStatus } from "@/db";
import { dayTime } from "./format";

export type Step = { title: string; text?: string; state: "done" | "now" | "next" };
export const isWaiting = (f: Fulfilment) => f === "awaiting_manual" || f === "awaiting_stock";
/** "Within 24 hours" reads as "usually within 24 hours" in the middle of a sentence. */
export const usually = (when: string) => `usually ${when.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`;

/** What has happened to an order and what comes next. Empty when there is nothing left to wait for. */
export function orderSteps(o: { status: OrderStatus; createdAt: Date; paidAt: Date | null; utr?: string | null }, items: { fulfilment: Fulfilment; when?: string | null }[]): Step[] {
  const placed: Step = { title: "Order placed", text: dayTime(o.createdAt), state: "done" };
  if (o.status === "pending" || o.status === "review") return [
    placed,
    o.status === "review" ? { title: "Checking your payment", text: `We look for it in our bank by hand${o.utr ? `, using reference ${o.utr}` : ""}.`, state: "now" } : { title: "Waiting for your bank", text: "This usually takes under a minute.", state: "now" },
    { title: "Getting it ready", state: "next" }, { title: "Ready to use", state: "next" },
  ];
  const left = items.filter((i) => isWaiting(i.fulfilment)), ready = items.length - left.length;
  if (!o.paidAt || !left.length || (o.status !== "paid" && o.status !== "partially_refunded")) return [];
  const times = [...new Set(left.map((i) => i.when).filter(Boolean))] as string[];
  return [
    placed, { title: "Payment confirmed", text: dayTime(o.paidAt), state: "done" },
    { title: "Getting it ready", text: [ready ? `${ready} of ${items.length} ready` : "", times.length === 1 ? usually(times[0]!) : ""].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()) || undefined, state: "now" },
    { title: "Ready to use", state: "next" },
  ];
}
