// Finds plans however people spell them: "sony liv", "gana", "zee 5", or only "cricket".
// It runs on the server for the results page and in the browser for suggestions, so both always agree.

export type Findable = { name: string; category?: string | null; tagline?: string | null; more?: string | null };

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const words = (s?: string | null) => plain(s ?? "").split(" ").filter(Boolean);

/** Words that say nothing about which plan someone wants. */
const FILLER = new Set("a an the and or of for to in on with my me i want need get buy best cheap cheapest low price cost rate offer offers deal deals discount online india indian subscription subscriptions subscribe plan plans pack account premium pro app login recharge renew renewal new".split(" "));
const LENGTH = /\b(\d+|one|half)\s*(days?|weeks?|months?|mo|years?|yrs?|saal|mahina|mahine)\b|\b(monthly|yearly|annual|annually|lifetime)\b/g;

/** Everyday words, and what our own product texts call the same thing. */
const ALSO: Record<string, string[]> = {
  movie: ["film"], movies: ["film"], cinema: ["film"], picture: ["film"], film: ["movie"], serial: ["show", "series"], serials: ["show", "series"], webseries: ["series"], drama: ["series", "show"], ott: ["streaming", "film"], tv: ["show", "streaming"],
  song: ["music"], songs: ["music"], gana: ["gaana", "music"], gaane: ["music"], gane: ["music"], audio: ["music"], music: ["song"],
  cricket: ["sport"], football: ["sport"], ipl: ["cricket", "sport"], f1: ["motorsport", "race"], match: ["sport", "live"], matches: ["sport", "live"], sports: ["sport"], game: ["sport"], games: ["sport"],
  gpt: ["chatgpt"], openai: ["chatgpt"], chatbot: ["chatgpt", "ai"], cloud: ["storage", "drive", "photos"], storage: ["gb", "drive"], backup: ["photos", "drive"],
  lab: ["blood"], checkup: ["blood"], health: ["blood"], medical: ["blood"], bangla: ["bengali"], cartoon: ["anime"], privacy: ["vpn"], proxy: ["vpn"],
};

/** True when two words differ by a typing mistake or two: a missing, extra, wrong or swapped letter. */
export function near(a: string, b: string) {
  const max = Math.min(a.length, b.length) < 4 ? 0 : Math.max(a.length, b.length) < 7 ? 1 : 2;
  if (a === b) return true;
  if (!max || Math.abs(a.length - b.length) > max || (a[0] !== b[0] && a.length < 6)) return false;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    before = last;
    last = row;
  }
  return last[b.length]! <= max;
}
/** The same, when only the first part of a long name was typed. */
const nearStart = (w: string, name: string) => near(w, name) || (w.length >= 5 && name.length > w.length && near(w, name.slice(0, w.length)));
const starts = (w: string, list: string[]) => list.some((x) => x.startsWith(w) || (x.length >= 4 && w.startsWith(x)));

function prepare(p: Findable) {
  const name = words(p.name);
  return { name, joined: name.join(""), category: words(p.category), tagline: words(p.tagline), more: words(p.more) };
}
type Ready = ReturnType<typeof prepare>;

function rate(w: string, p: Ready): number {
  if (p.name.includes(w)) return 100;
  if (p.name.some((x) => x.startsWith(w))) return 80;
  if (w.length >= 3 && p.joined.includes(w)) return 60;
  if (p.name.some((x) => nearStart(w, x)) || nearStart(w, p.joined)) return 45;
  if (starts(w, p.category)) return 40;
  if (starts(w, p.tagline)) return 30;
  if (starts(w, p.more)) return 15;
  return 0;
}
const best = (w: string, p: Ready) => Math.max(rate(w, p), ...(ALSO[w] ?? []).map((x) => rate(x, p) * 0.8));

/** The words that matter in a search, without fillers such as "buy" or "1 year". */
export function meaning(query: string) {
  const all = words(query.slice(0, 80)), useful = words(plain(query.slice(0, 80)).replace(LENGTH, " ")).filter((w) => !FILLER.has(w));
  return (useful.length ? useful : all).slice(0, 8);
}

/** Best matches first. `exact` is false when a plan matches only part of what was typed. */
export function find<T extends Findable>(query: string, items: T[]): { hits: T[]; exact: boolean } {
  const wanted = meaning(query);
  if (!wanted.length) return { hits: [], exact: false };
  const whole = wanted.join(""), rows = items.map((item, i) => {
    const p = prepare(item);
    const together = whole === p.joined ? 220 : whole.length >= 3 && p.joined.startsWith(whole) ? 170 : whole.length >= 4 && p.joined.includes(whole) ? 130 : nearStart(whole, p.joined) ? 110 : 0;
    const each = wanted.map((w) => best(w, p)), found = each.filter(Boolean).length;
    return { item, i, all: together > 0 || found === wanted.length, score: Math.max(together, each.reduce((a, b) => a + b, 0) / wanted.length), named: Math.max(0, ...each) >= 45 };
  });
  const order = (a: (typeof rows)[number], b: (typeof rows)[number]) => b.score - a.score || a.i - b.i;
  const all = rows.filter((r) => r.all && r.score > 0).sort(order);
  if (all.length) return { hits: all.map((r) => r.item), exact: true };
  return { hits: rows.filter((r) => r.named).sort(order).map((r) => r.item), exact: false };
}

/** The different words of a text, short enough to send to the browser for suggestions. */
export const keywords = (...text: (string | null | undefined)[]) => [...new Set(text.flatMap((t) => words(t)))].filter((w) => w.length > 1 && !FILLER.has(w)).join(" ").slice(0, 400);
