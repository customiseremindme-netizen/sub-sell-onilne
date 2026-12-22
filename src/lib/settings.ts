import { cache } from "react";
import { db, settings } from "@/db";

export const SETTING_DEFAULTS = {
  storeName: "SubSell",
  tagline: "Streaming, music, sports and AI plans, on your own account.",
  announcement: "",
  heroTitle: "Your plans, on your own account.",
  heroText: "Streaming, music, sports and AI plans added to your own number or email. Pay in rupees, and keep your password to yourself.",
  legalName: "",
  address: "",
  jurisdiction: "",
  supportEmail: "",
  supportPhone: "",
  whatsapp: "",
  supportHours: "10 am to 7 pm, Monday to Saturday",
  grievanceOfficer: "",
  adminAlertEmail: "",
  udyam: "",
  community: "",
  gstin: "",
  gstRate: 0,
  sellerState: "",
  invoicePrefix: "INV",
  razorpayEnabled: true,
  upiEnabled: false,
  upiId: "",
  upiName: "",
  referralEnabled: true,
  referralDiscountPercent: 5,
  referralRewardPaise: 2500,
  referralMinOrderPaise: 29900,
  comboPercent: 0,
  comboMin: 3,
  lowStockThreshold: 5,
  refundWindowDays: 3,
  refundProcessDays: 7,
  requireAdmin2fa: true,
};
export type Settings = typeof SETTING_DEFAULTS;
export type SettingKey = keyof Settings;

const TTL = 15_000;
const mem = globalThis as unknown as { settingsCache?: { at: number; value: Settings } };

export const getSettings = cache(async (): Promise<Settings> => {
  if (mem.settingsCache && Date.now() - mem.settingsCache.at < TTL) return mem.settingsCache.value;
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const r of await db.select().from(settings)) {
    if (r.key in SETTING_DEFAULTS) out[r.key] = JSON.parse(r.value);
  }
  mem.settingsCache = { at: Date.now(), value: out as Settings };
  return out as Settings;
});

export async function saveSettings(patch: Partial<Settings>) {
  for (const [key, v] of Object.entries(patch)) {
    const value = JSON.stringify(v);
    await db.insert(settings).values({ key, value }).onDuplicateKeyUpdate({ set: { value } });
  }
  mem.settingsCache = undefined;
}
