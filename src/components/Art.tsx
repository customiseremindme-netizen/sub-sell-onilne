import type { ProductType } from "@/db";

export const ACCENTS = {
  plum: ["#5b2496", "#f0c9ff"], gold: ["#ffb71b", "#5a3200"], teal: ["#0f766e", "#b8f2e6"],
  coral: ["#e4573d", "#ffe3d6"], sky: ["#2466c9", "#cfe4ff"], leaf: ["#3f7d20", "#dcf5c4"],
} as const;
export type Accent = keyof typeof ACCENTS;

/** Product picture. Without an uploaded image it draws a pattern that says how the item arrives. */
export function Art({ type, accent, image, name, className = "" }: { type: ProductType; accent: string; image?: string | null; name: string; className?: string }) {
  if (image) return <img src={`/media/${image}`} alt={name} loading="lazy" className={`object-cover ${className}`} />;
  const [bg, fg] = ACCENTS[(accent in ACCENTS ? accent : "plum") as Accent];
  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden className={className} style={{ background: bg }}>
      <g fill="none" stroke={fg} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round">
        {type === "file" && [0, 1, 2, 3].map((i) => <path key={i} opacity={1 - i * 0.24} d={`M${70 + i * 18} ${124 - i * 20} h148 a10 10 0 0 0 10 -10 v-62 h-168 v62 a10 10 0 0 0 10 10z`} fill={bg} />)}
        {type === "key" && <><circle cx="104" cy="90" r="42" /><circle cx="104" cy="90" r="13" /><path d="M146 90 H270 M214 90 v30 M242 90 v22 M270 90 v30" /></>}
        {type === "manual" && <><rect x="62" y="42" width="196" height="96" rx="48" /><circle cx="210" cy="90" r="29" fill={fg} /><path d="M98 90 h44" opacity=".55" /></>}
        {type === "membership" && [62, 44, 26].map((r, i) => <g key={r} opacity={1 - i * 0.22}><circle cx="124" cy="90" r={r} /><circle cx="196" cy="90" r={r} /></g>)}
      </g>
    </svg>
  );
}
