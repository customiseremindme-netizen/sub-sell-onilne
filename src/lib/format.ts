export const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2,
  }).format(paise / 100);

const TZ = "Asia/Kolkata";
export const day = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: TZ }).format(d) : "–";
/** How long something has waited: "25 min", "3 h", "2 days". */
export const waited = (d: Date) => { const m = Math.max(0, Math.floor((Date.now() - d.getTime()) / 60_000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} days`; };
export const hoursSince = (d: Date) => (Date.now() - d.getTime()) / 3600_000;
export const dayTime = (d: Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ }).format(d) : "–";

export function term(days: number | null) {
  if (!days) return "Lifetime";
  if (days % 365 === 0) return days === 365 ? "1 year" : `${days / 365} years`;
  if (days % 30 === 0) return days === 30 ? "1 month" : `${days / 30} months`;
  return days === 1 ? "1 day" : `${days} days`;
}
/** The length of a plan, unless its name already says it ("12 months"). */
export const termNote = (name: string, days: number | null, lead = "") => (name.toLowerCase().includes(term(days).toLowerCase()) ? "" : lead + term(days));
export const bytes = (n: number) =>
  n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)} GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);

export const DAY = 86_400_000;
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/** Where a plan ends up. This is the first thing a buyer needs to know, so every product shows it. */
export const ACCESS_LABEL = {
  number: "On your mobile number", email: "On your own email", link: "Link for your own account", code: "Code for your own account", file: "Download", membership: "Opens in your account",
} as const;
export type AccessKind = keyof typeof ACCESS_LABEL;
export const accessOf = (p: { type: "file" | "key" | "manual" | "membership"; access?: string | null }): AccessKind =>
  p.type === "file" ? "file" : p.type === "membership" ? "membership" : p.type === "key" ? "code" : p.access && p.access in ACCESS_LABEL ? (p.access as AccessKind) : "email";
export const arrives = (p: { type: "file" | "key" | "manual" | "membership"; deliveryTime?: string | null }) => p.deliveryTime || (p.type === "manual" ? "Within 24 hours" : "Straight after payment");
export const TYPE_LABEL = { file: "Download", key: "Licence key", manual: "Activation", membership: "Membership" } as const;

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
];
/** Whole percent below the official price, or 0 when the difference is too small to mention. */
export const percentOff = (v: { pricePaise: number; comparePaise: number | null }) => {
  const off = v.comparePaise && v.comparePaise > v.pricePaise ? Math.floor((1 - v.pricePaise / v.comparePaise) * 100) : 0;
  return off >= 5 ? off : 0;
};
/** True when the buyer has to type a mobile number, so that it can be checked before they pay. */
export const wantsNumber = (p: { access?: string | null; activationPrompt?: string | null }) => p.access === "number" || /\bmobile number\b/i.test(p.activationPrompt ?? "");
/** The checkout question, with the product's name in front unless the question already says it. */
export const askLabel = (p: { name: string; activationPrompt?: string | null }) => (p.activationPrompt!.toLowerCase().includes(p.name.split(/[ ,]/)[0]!.toLowerCase()) ? p.activationPrompt! : `${p.name}: ${p.activationPrompt}`);

/** "Chrome on Android", from what the browser says about itself. */
export const deviceName = (ua: string | null) => {
  const s = ua || "";
  const b = /Edg\//.test(s) ? "Edge" : /OPR\//.test(s) ? "Opera" : /Chrome\//.test(s) ? "Chrome" : /Firefox\//.test(s) ? "Firefox" : /Safari\//.test(s) ? "Safari" : "Browser";
  const o = /Android/.test(s) ? "Android" : /iPhone|iPad/.test(s) ? "iPhone or iPad" : /Windows/.test(s) ? "Windows" : /Mac OS/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "unknown device";
  return `${b} on ${o}`;
};
