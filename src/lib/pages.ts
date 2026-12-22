import type { Settings } from "./settings";

/** Fills {{placeholders}} in legal pages and answers from the store settings. */
export function fillIn(text: string, s: Settings) {
  const v: Record<string, string> = {
    store: s.storeName, legal_name: s.legalName || s.storeName, address: s.address || "address to be added", jurisdiction: s.jurisdiction || "our registered city",
    support_email: s.supportEmail || "our contact form", support_phone: s.supportPhone || "the number on our contact page", support_hours: s.supportHours,
    grievance_officer: s.grievanceOfficer || "our Grievance Officer", refund_days: String(s.refundWindowDays), refund_process_days: String(s.refundProcessDays),
    gstin: s.gstin || "not registered", referral_percent: String(s.referralDiscountPercent), referral_reward: `Rs ${s.referralRewardPaise / 100}`, referral_minimum: `Rs ${s.referralMinOrderPaise / 100}`,
  };
  return text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => v[k] ?? m);
}
