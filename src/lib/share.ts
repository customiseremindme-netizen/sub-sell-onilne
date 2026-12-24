import type { ProductType } from "@/db";
import { sha256 } from "./crypto";
import { percentOff, rupees, term } from "./format";

export const PICTURE = { width: 1200, height: 630 };
/** Leaves out signs the picture's font cannot draw. */
const plain = (s: string) => s.normalize("NFC").replace(/[^\x20-\x7e\xa0-\xff₹–—‘’“”•…−]/g, "").replace(/\s+/g, " ").trim();

type Shown = { name: string; type: ProductType; accent: string; image: string | null; cat: string | null; variants: { name: string; pricePaise: number; comparePaise: number | null; durationDays: number | null }[] };
/** What the picture of a product says: the cheapest plan, its official price and its length. */
export function pictureText(p: Shown, s: { storeName: string }) {
  const v = p.variants.reduce((a, b) => (b.pricePaise < a.pricePaise ? b : a));
  return { name: plain(p.name) || "Plan", type: p.type, accent: p.accent, image: p.image, cat: p.cat, from: p.variants.length > 1, price: v.pricePaise ? rupees(v.pricePaise) : "Free", was: percentOff(v) ? rupees(v.comparePaise!) : "", term: v.durationDays ? term(v.durationDays) : "", store: plain(s.storeName) };
}
/** The picture's address changes with what it shows, because WhatsApp and others keep a picture for as long as its address stays the same. */
export const picture = (p: Shown & { slug: string }, s: { storeName: string }) => ({ url: `/share/${p.slug}?v=${sha256(JSON.stringify(pictureText(p, s))).slice(0, 8)}`, ...PICTURE, alt: p.name });
