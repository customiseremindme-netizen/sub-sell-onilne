import type { Role } from "@/db";
import { razorpayOpenTo } from "./connect";
import { DEMO_PAYMENTS } from "./env";
import { getSettings } from "./settings";

export type PayMethod = { id: "razorpay" | "upi" | "demo"; title: string; text: string };

/** The ways this person can pay right now. An empty list means the shop cannot take orders yet. */
export async function payMethods(role?: Role): Promise<PayMethod[]> {
  const s = await getSettings(), list: PayMethod[] = [];
  if (s.razorpayEnabled && (await razorpayOpenTo(role))) list.push({ id: "razorpay", title: "UPI, cards, net banking, wallets", text: "Paid securely through Razorpay. Delivery is automatic." });
  if (s.upiEnabled && s.upiId) list.push({ id: "upi", title: "Any UPI app", text: "Pay with Google Pay, PhonePe, Paytm or another app, then enter the reference. We check it by hand, so delivery takes longer." });
  if (DEMO_PAYMENTS) list.push({ id: "demo", title: "Test payment", text: "Only visible on a test site. No money moves." });
  return list;
}

/** The cart as a message a customer can send us. */
export const cartText = (lines: { product: { name: string }; variant: { name: string }; qty: number }[]) => `Hi, I would like to order:\n${lines.map((l) => `- ${l.product.name}, ${l.variant.name}${l.qty > 1 ? ` (${l.qty} of these)` : ""}`).join("\n")}`;
