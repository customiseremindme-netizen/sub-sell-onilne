import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { UserError } from "./orders";

export type FormState = { ok?: boolean; error?: string; message?: string; fields?: Record<string, string>; data?: Record<string, unknown> } | null;
export type FormAction = (prev: FormState, fd: FormData) => Promise<FormState>;

export const fail = (error: string, fields?: Record<string, string>): NonNullable<FormState> => ({ ok: false, error, fields });
export const done = (message = "Saved.", data?: Record<string, unknown>): FormState => ({ ok: true, message, data });

/** Validates a form. On failure returns field messages ready to show next to each input. */
export function parse<T extends z.ZodType>(schema: T, fd: FormData): { data: z.output<T>; bad?: undefined } | { data?: undefined; bad: NonNullable<FormState> } {
  const raw: Record<string, unknown> = {};
  for (const k of new Set(fd.keys())) if (!k.startsWith("$")) raw[k] = fd.get(k);
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data };
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[String(i.path[0] ?? "")] ??= i.message;
  return { bad: fail("Please check the highlighted fields.", fields) };
}

/** Turns expected problems into a message and hides the details of unexpected ones. */
export async function guard(fn: () => Promise<FormState>): Promise<FormState> {
  try { return await fn(); } catch (e) {
    unstable_rethrow(e);
    if (e instanceof UserError) return fail(e.message);
    console.error(e);
    return fail("Something went wrong on our side. Please try again.");
  }
}

// Shared field rules
export const zEmail = z.string().trim().toLowerCase().max(190).pipe(z.email("Enter a valid email address."));
export const zName = z.string().trim().min(2, "Enter your name.").max(100);
export const zPhone = z.string().trim().transform((s) => s.replace(/[\s-]/g, "")).pipe(z.string().regex(/^(\+?\d{10,15})?$/, "Enter a valid phone number.")).transform((s) => s || null);
/** An Indian mobile number in any common spelling, kept as its 10 digits. */
export const zMobile = z.string().transform((s) => s.replace(/[\s\-()]/g, "").replace(/^(\+?91|0)(?=\d{10}$)/, "")).pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number."));
const COMMON = ["password", "12345678", "qwerty", "iloveyou", "admin123", "welcome1", "letmein", "india123", "abcd1234", "11111111"];
export const zPassword = z.string().min(10, "Use at least 10 characters.").max(128, "Use at most 128 characters.")
  .refine((p) => new Set(p).size >= 5, "Use a wider mix of characters.")
  .refine((p) => !COMMON.some((c) => p.toLowerCase().startsWith(c)), "That password is too easy to guess.");
export const zId = z.coerce.number().int().positive();
export const zCheck = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());
export const zOpt = (max: number) => z.string().trim().max(max).transform((s) => s || null).nullish().transform((s) => s ?? null);
/** "499" or "499.50" rupees to paise. */
export const zRupees = z.string().trim().regex(/^\d{1,7}(\.\d{1,2})?$/, "Enter an amount in rupees, like 499.").transform((s) => Math.round(Number(s) * 100));
export const zRupeesOpt = z.preprocess((v) => (v === "" || v == null ? null : v), zRupees.nullable());
export const zIntOpt = (min: number, max: number) => z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(min).max(max).nullable());
/** A datetime-local value typed by an admin in India. */
export const zDateOpt = z.preprocess((v) => (v ? v : null), z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/).transform((s) => new Date(s + ":00+05:30")).nullable());
