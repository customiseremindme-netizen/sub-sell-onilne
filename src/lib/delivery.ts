import { accessOf } from "./format";

type Sold = { name: string; type: "file" | "key" | "manual" | "membership"; access?: string | null };

/** The line a person replaces before sending. The server refuses a note that still has it. */
export const UNFINISHED = /PASTE THE (LINK|CODE) HERE/;

/** A note for the customer that fits how the plan arrives, so most orders need one click and no typing. */
export function readyNote(p: Sold, typed: string | null) {
  const name = p.name.split(",")[0]!, on = typed ? ` on ${typed}` : "";
  switch (accessOf(p)) {
    case "number": return `${name} is active${on}. Open the app and sign in with this number. The plan shows in your profile.`;
    case "email": return `${name} is active${on}. Sign in with this email address. The plan shows in your account.`;
    case "link": return `Here is your ${name} link:\nPASTE THE LINK HERE\n\nSign in to your own account in the same browser first. Then open the link and accept the plan.`;
    case "code": return `Here is your ${name} code:\nPASTE THE CODE HERE\n\nThe steps to use it are under "How to activate it" on this page.`;
    default: return "";
  }
}

/** Brands send a one-time code while a plan is added. Customers are told we ask for it only in this conversation. */
export const askForCode = (p: Sold, typed: string | null) =>
  `We are activating ${p.name}${typed ? ` on ${typed}` : ""} now. You will get a one-time code (OTP) by SMS. Please reply here with that code. It works only for a few minutes.`;
export const takesLonger = (p: Sold) => `${p.name} is taking a little longer than usual. We are working on it and will tell you as soon as it is active. Thank you for waiting.`;

/** The number as wa.me and tel: links need it, or null when it is not one we can use. */
export function dialable(phone: string | null) {
  const d = (phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return /^[6-9]\d{9}$/.test(d) ? `91${d}` : d.length > 10 && d.length < 16 ? d : null;
}
