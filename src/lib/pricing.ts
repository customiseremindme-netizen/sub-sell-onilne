/** Pure price arithmetic in integer paise. No database access, so every rule here is unit tested. */
export type CouponRule = { type: "percent" | "flat"; value: number; minPaise: number; maxDiscountPaise: number | null };

export function couponDiscount(c: CouponRule, subtotal: number) {
  if (subtotal < c.minPaise) return 0;
  let d = c.type === "percent" ? Math.floor((subtotal * c.value) / 100) : c.value;
  if (c.maxDiscountPaise !== null) d = Math.min(d, c.maxDiscountPaise);
  return Math.max(0, Math.min(d, subtotal));
}

export function totals(input: { lines: { unitPaise: number; qty: number }[]; discount: number; creditAvailable: number; useCredit: boolean; gstRate: number }) {
  const subtotal = input.lines.reduce((s, l) => s + l.unitPaise * l.qty, 0);
  const discount = Math.max(0, Math.min(input.discount, subtotal));
  const net = subtotal - discount;
  let credit = input.useCredit ? Math.max(0, Math.min(input.creditAvailable, net)) : 0;
  // Payment gateways reject charges below Rs 1, so leave either nothing or at least Rs 1 to pay.
  if (net - credit > 0 && net - credit < 100) credit = Math.max(0, net - 100);
  // Prices include GST. Store credit is a way of paying, so it does not reduce the taxable value.
  const tax = input.gstRate > 0 ? Math.round((net * input.gstRate) / (100 + input.gstRate)) : 0;
  return { subtotal, discount, credit, tax, total: net - credit };
}

/** What is left of one plan sold on its own after an offer, before payment fees. Negative means the offer sells it at a loss. */
export function afterOffer(v: { pricePaise: number; costPaise: number }, o: { percent: number; rewardPaise?: number; minPaise?: number }) {
  const paid = v.pricePaise - Math.floor((v.pricePaise * o.percent) / 100);
  return paid - v.costPaise - (o.rewardPaise && paid >= (o.minPaise ?? 0) ? o.rewardPaise : 0);
}

/** Intra-state sales split into CGST + SGST, everything else is IGST. */
export function splitGst(tax: number, sellerState: string, buyerState: string | null) {
  if (buyerState && sellerState && buyerState !== sellerState) return { igst: tax, cgst: 0, sgst: 0 };
  const cgst = Math.floor(tax / 2);
  return { igst: 0, cgst, sgst: tax - cgst };
}

export const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
