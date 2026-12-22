import Link from "@/components/Link";
import type { ReactNode } from "react";
import type { Fulfilment, OrderStatus } from "@/db";

type Tone = "good" | "warn" | "bad" | "plain" | "brand";
const TONE: Record<Tone, string> = { good: "bg-good-bg text-good", warn: "bg-warn-bg text-warn", bad: "bg-bad-bg text-bad", plain: "bg-tint text-ink", brand: "bg-brand text-brand-ink" };
export const Chip = ({ tone = "plain", children }: { tone?: Tone; children: ReactNode }) => <span className={`chip ${TONE[tone]}`}>{children}</span>;

const ORDER: Record<OrderStatus, [string, Tone]> = {
  pending: ["Waiting for payment", "warn"], review: ["Checking payment", "warn"], paid: ["Paid", "good"],
  partially_refunded: ["Partly refunded", "plain"], refunded: ["Refunded", "plain"], cancelled: ["Cancelled", "plain"],
};
export const OrderChip = ({ s }: { s: OrderStatus }) => <Chip tone={ORDER[s][1]}>{ORDER[s][0]}</Chip>;
const ITEM: Record<Fulfilment, [string, Tone]> = {
  pending: ["Waiting for payment", "plain"], awaiting_stock: ["Arriving soon", "warn"], awaiting_manual: ["Being activated", "warn"], delivered: ["Delivered", "good"], revoked: ["Ended", "plain"],
};
export const ItemChip = ({ s }: { s: Fulfilment }) => <Chip tone={ITEM[s][1]}>{ITEM[s][0]}</Chip>;

export function Empty({ title, children, href, cta }: { title: string; children?: ReactNode; href?: string; cta?: string }) {
  return (
    <div className="card grid justify-items-center gap-3 px-6 py-14 text-center">
      <h2 className="text-xl">{title}</h2>
      {children && <p className="max-w-md text-muted">{children}</p>}
      {href && <Link href={href} className="btn btn-gold mt-2">{cta}</Link>}
    </div>
  );
}
export function Notice({ tone = "plain", children }: { tone?: "good" | "warn" | "bad" | "plain"; children: ReactNode }) {
  return <div role={tone === "bad" ? "alert" : "status"} className={`rounded-xl px-4 py-3 ${TONE[tone]}`}>{children}</div>;
}
export const Honeypot = () => <div aria-hidden className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>;
export const Stars = ({ n }: { n: number }) => <span role="img" aria-label={`${n} out of 5`} className="tracking-wider text-warn">{"★".repeat(Math.round(n))}<span className="opacity-30">{"★".repeat(5 - Math.round(n))}</span></span>;
