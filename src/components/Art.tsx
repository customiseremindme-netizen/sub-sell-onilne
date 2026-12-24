import type { ReactNode } from "react";
import type { ProductType } from "@/db";

export const ACCENTS = {
  plum: ["#6a2fb5", "#f6e7ff"], gold: ["#ffb71b", "#3a2100"], teal: ["#0b7a6f", "#dcfff8"], coral: ["#c5421f", "#fff1ea"], sky: ["#2366cf", "#e8f1ff"], leaf: ["#3c7d24", "#eaffdc"],
  rose: ["#bf2c62", "#ffe9f1"], indigo: ["#3d41c6", "#e9eaff"], sand: ["#ecdfc6", "#3a2912"], mint: ["#94e2c2", "#0b3a2a"],
} as const;
export type Accent = keyof typeof ACCENTS;
export const colours = (accent: string) => ACCENTS[(accent in ACCENTS ? accent : "plum") as Accent];

/** One bold shape per kind of product, drawn on a 100 by 100 grid. */
const GLYPHS: Record<string, ReactNode> = {
  play: <path d="M30 16 L84 50 L30 84 Z" fill="currentColor" stroke="currentColor" strokeWidth="14" strokeLinejoin="round" />,
  music: <g stroke="currentColor" strokeWidth="13" strokeLinecap="round"><path d="M10 40v20M30 22v56M50 34v32M70 12v76M90 38v24" /></g>,
  sport: <g fill="none" stroke="currentColor"><circle cx="50" cy="50" r="43" strokeWidth="12" /><path d="M36 12c14 24 14 52 0 76M64 12c-14 24-14 52 0 76" strokeWidth="6" strokeDasharray="7 7" /></g>,
  ai: <g stroke="currentColor" strokeWidth="16" strokeLinecap="round"><path d="M50 10v80M15.400 30l69.200 40M84.600 30L15.400 70" /></g>,
  design: <g fill="currentColor"><circle cx="30" cy="68" r="26" /><rect x="50" y="8" width="42" height="42" rx="6" /><path d="M76 58l20 36H56z" /></g>,
  learn: <path d="M50 26C38 14 22 12 6 16v62c16-4 32-2 44 10 12-12 28-14 44-10V16c-16-4-32-2-44 10zm0 0v62" fill="none" stroke="currentColor" strokeWidth="11" strokeLinejoin="round" />,
  shield: <g><path d="M50 6 88 20v28c0 24-16 38-38 46C28 86 12 72 12 48V20z" fill="currentColor" /></g>,
  gift: <g fill="none" stroke="currentColor" strokeWidth="11" strokeLinejoin="round"><rect x="8" y="34" width="84" height="58" rx="6" /><path d="M50 34v58M50 34C42 8 18 8 22 24c2 8 14 10 28 10zm0 0C58 8 82 8 78 24c-2 8-14 10-28 10z" /></g>,
  health: <path d="M36 8h28v28h28v28H64v28H36V64H8V36h28z" fill="currentColor" stroke="currentColor" strokeWidth="6" strokeLinejoin="round" />,
  key: <g fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round"><circle cx="28" cy="50" r="20" /><path d="M48 50h46M74 50v18M92 50v22" /></g>,
  files: <g fill="none" stroke="currentColor" strokeWidth="9" strokeLinejoin="round"><path d="M8 34h60v56H8zM20 34V20h60v58H68M32 20V6h60v58H80" /></g>,
  work: <g fill="currentColor"><rect x="6" y="6" width="38" height="38" rx="8" /><rect x="56" y="6" width="38" height="38" rx="19" /><rect x="6" y="56" width="38" height="38" rx="19" /><rect x="56" y="56" width="38" height="38" rx="8" /></g>,
  rings: <g fill="none" stroke="currentColor" strokeWidth="11"><circle cx="34" cy="50" r="28" /><circle cx="66" cy="50" r="28" /></g>,
};
const BY_CATEGORY: [RegExp, string][] = [[/music|audio/, "music"], [/ott|stream|video|film|^subscriptions/, "play"], [/sport|game|gaming/, "sport"], [/ai\b|productiv/, "ai"], [/design|photo/, "design"], [/learn|course|book/, "learn"], [/vpn|cloud|secur/, "shield"], [/gift/, "gift"], [/health/, "health"], [/business|office/, "work"]];
const BY_TYPE: Record<ProductType, string> = { file: "files", key: "key", manual: "play", membership: "rings" };
export const shapeOf = (type: ProductType, cat?: string | null) => GLYPHS[(cat && BY_CATEGORY.find(([re]) => re.test(cat))?.[1]) || BY_TYPE[type]];
export const Glyph = ({ type, cat, className = "" }: { type: ProductType; cat?: string | null; className?: string }) => <svg viewBox="0 0 100 100" className={className} aria-hidden>{shapeOf(type, cat)}</svg>;

/** Breaks a name over up to three lines and picks the largest type that fits, in hundredths of the card's width. `tall` is the height it may take. */
export function fitName(name: string, max = 19, tall = 39) {
  const words = name.split(/\s+/).filter(Boolean);
  let best = { lines: [name], size: 0 };
  const cut = (from: number, left: number): string[][] => left === 1 ? [[words.slice(from).join(" ")]] : Array.from({ length: words.length - from - left + 1 }, (_, i) => cut(from + i + 1, left - 1).map((r) => [words.slice(from, from + i + 1).join(" "), ...r])).flat();
  for (let n = 1; n <= Math.min(3, words.length); n++) for (const lines of cut(0, n)) {
    const size = Math.min(max, 84 / (0.545 * Math.max(...lines.map((l) => l.length))), tall / n);
    if (size > best.size + 0.01) best = { lines, size };
  }
  return best;
}

/** The product drawn as a prepaid card. An uploaded picture replaces the drawing. */
export function Art({ type, accent, image, name, cat, label, className = "" }: { type: ProductType; accent: string; image?: string | null; name: string; cat?: string | null; label?: ReactNode; className?: string }) {
  const [bg, fg] = colours(accent);
  const { lines, size } = fitName(name);
  return (
    <span className={`face ${className}`} aria-hidden={image ? undefined : true}>
      {image ? <span className="face-in"><img src={`/media/${image}`} alt={name} loading="lazy" className="size-full object-cover" /></span> : (
        <span className="face-in" style={{ background: bg, color: fg }}>
          <Glyph type={type} cat={cat} className="face-glyph" />
          <span className="face-name" style={{ fontSize: `${size.toFixed(2)}cqw` }}>{lines.map((l, i) => <span key={i} className="block">{l}</span>)}</span>
          {label && <span className="face-label">{label}</span>}
        </span>
      )}
    </span>
  );
}
