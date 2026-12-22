import { z } from "zod";
import { slugify } from "./format";

/** The product spreadsheet: one row per plan. Shared by the import, the download and the tests, with no database access. */
export const COLUMNS = ["product", "category", "status", "type", "summary", "access", "delivery_time", "ask_buyer", "colour", "plan", "days", "price", "official_price", "supplier_cost", "warranty_days", "most_per_order", "about", "how_to", "important", "supplier_note"] as const;
export type Column = (typeof COLUMNS)[number];

/** Reads CSV with quoted cells, line breaks inside quotes, and either comma or semicolon (some Excel versions) between cells. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, "");
  const head = s.slice(0, s.indexOf("\n") < 0 ? undefined : s.indexOf("\n"));
  const sep = !head.includes(",") && head.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, "")); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** A leading =, +, -, @ or tab would run as a formula when the file is opened in a spreadsheet. */
export const csvCell = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";

const money = z.string().transform((s) => s.replace(/[₹,\s]/g, "")).pipe(z.string().regex(/^\d{1,7}(\.\d{1,2})?$/, "must be an amount in rupees, like 449")).transform((s) => Math.round(Number(s) * 100));
const whole = (min: number, max: number) => z.string().regex(/^\d+$/, "must be a whole number").transform(Number).pipe(z.number().min(min, `must be ${min} or more`).max(max, `must be ${max} or less`));
const blank = <T extends z.ZodType>(t: T) => z.preprocess((v) => (v === "" || v == null ? undefined : v), t.optional());
const words = (max: number) => blank(z.string().max(max, `must be ${max} characters or fewer`));

const Row = z.object({
  product: z.string().min(2, "is missing").max(120), plan: z.string().min(1, "is missing").max(80), price: money,
  category: words(80), status: blank(z.enum(["draft", "active", "archived"], "must be draft, active or archived")), type: blank(z.enum(["manual", "key", "file", "membership"], "must be manual, key, file or membership")),
  summary: words(200), access: blank(z.enum(["number", "email", "link", "code"], "must be number, email, link or code")), delivery_time: words(60), ask_buyer: words(160), colour: words(16),
  days: blank(whole(1, 36500)), official_price: blank(money), supplier_cost: blank(money), warranty_days: blank(whole(0, 3650)), most_per_order: blank(whole(1, 50)),
  about: words(20000), how_to: words(10000), important: words(10000), supplier_note: words(500),
});
export type SheetRow = z.output<typeof Row> & { slug: string; line: number };

export function readSheet(text: string): { rows: SheetRow[]; errors: string[] } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { rows: [], errors: ["The file is empty."] };
  const cols = head.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const missing = ["product", "plan", "price"].filter((c) => !cols.includes(c));
  if (missing.length) return { rows: [], errors: [`The first line must name the columns. Missing: ${missing.join(", ")}.`] };
  if (body.length > 1000) return { rows: [], errors: ["Please import at most 1,000 plans at a time."] };
  const rows: SheetRow[] = [], errors: string[] = [], seen = new Set<string>();
  body.forEach((cells, i) => {
    const line = i + 2;
    const raw = Object.fromEntries(cols.map((c, n) => [c, (cells[n] ?? "").trim().replace(/^'(?=[=+\-@])/, "")]));
    const r = Row.safeParse(raw);
    if (!r.success) { for (const e of r.error.issues.slice(0, 3)) errors.push(`Row ${line}: ${String(e.path[0])} ${e.message}.`); return; }
    const slug = slugify(r.data.product), key = `${slug}|${r.data.plan.toLowerCase()}`;
    if (!slug) errors.push(`Row ${line}: product needs letters or numbers.`);
    else if (seen.has(key)) errors.push(`Row ${line}: ${r.data.product}, ${r.data.plan} is in the file twice.`);
    seen.add(key);
    rows.push({ ...r.data, slug, line });
  });
  return { rows, errors };
}
