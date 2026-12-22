import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { blindIndex, checkTotp, decrypt, encrypt, hashPassword, totpAt, verifyPassword } from "@/lib/crypto";
import { Markdown } from "@/lib/markdown";
import { couponDiscount, GSTIN_RE, splitGst, totals } from "@/lib/pricing";
import { validCheckoutSignature, validWebhookSignature } from "@/lib/razorpay";

const pct = (value: number, x = {}) => ({ type: "percent" as const, value, minPaise: 0, maxDiscountPaise: null, ...x });

describe("prices", () => {
  it("applies percent, flat, minimum and maximum", () => {
    expect(couponDiscount(pct(10), 49900)).toBe(4990);
    expect(couponDiscount(pct(50, { maxDiscountPaise: 10000 }), 100000)).toBe(10000);
    expect(couponDiscount(pct(10, { minPaise: 50000 }), 49900)).toBe(0);
    expect(couponDiscount({ ...pct(0), type: "flat", value: 99900 }, 49900)).toBe(49900);
  });
  it("never goes below zero and never leaves less than one rupee to charge", () => {
    const lines = [{ unitPaise: 10050, qty: 1 }];
    expect(totals({ lines, discount: 999999, creditAvailable: 0, useCredit: false, gstRate: 0 }).total).toBe(0);
    expect(totals({ lines, discount: 0, creditAvailable: 10000, useCredit: true, gstRate: 0 })).toMatchObject({ credit: 9950, total: 100 });
    expect(totals({ lines, discount: 0, creditAvailable: 99999, useCredit: true, gstRate: 0 })).toMatchObject({ credit: 10050, total: 0 });
  });
  it("takes GST out of the price and splits it by state", () => {
    expect(totals({ lines: [{ unitPaise: 11800, qty: 1 }], discount: 0, creditAvailable: 0, useCredit: false, gstRate: 18 }).tax).toBe(1800);
    expect(splitGst(1801, "Tamil Nadu", "Tamil Nadu")).toEqual({ igst: 0, cgst: 900, sgst: 901 });
    expect(splitGst(1800, "Tamil Nadu", "Kerala")).toEqual({ igst: 1800, cgst: 0, sgst: 0 });
    expect(GSTIN_RE.test("33ABCDE1234F1Z5")).toBe(true);
    expect(GSTIN_RE.test("33ABCDE1234F1X5")).toBe(false);
  });
});

describe("secrets", () => {
  it("encrypts with a fresh nonce and detects tampering", () => {
    const a = encrypt("KEY-123"), b = encrypt("KEY-123");
    expect(a).not.toBe(b);
    expect(decrypt(a)).toBe("KEY-123");
    const [v, iv, tag, body] = a.split(".");
    expect(() => decrypt([v, iv, tag, (body![0] === "A" ? "B" : "A") + body!.slice(1)].join("."))).toThrow();
    expect(blindIndex("x")).toBe(blindIndex("x"));
  });
  it("checks passwords", async () => {
    const h = await hashPassword("correct horse battery");
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(await verifyPassword("anything", null)).toBe(false);
  });
  it("matches the RFC 6238 test values and refuses a reused code", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890"
    expect(totpAt(secret, Math.floor(59 / 30))).toBe("287082");
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
    const now = 1111111109_000, step = checkTotp(secret, "081804", null, now);
    expect(step).toBe(37037036);
    expect(checkTotp(secret, "081804", step, now)).toBeNull();
  });
  it("accepts only correctly signed payment messages", () => {
    const sign = (k: string, d: string) => createHmac("sha256", k).update(d).digest("hex");
    expect(validCheckoutSignature("order_1", "pay_1", sign("test-key-secret", "order_1|pay_1"))).toBe(true);
    expect(validCheckoutSignature("order_1", "pay_2", sign("test-key-secret", "order_1|pay_1"))).toBe(false);
    expect(validWebhookSignature("{}", sign("test-webhook-secret", "{}"))).toBe(true);
    expect(validWebhookSignature("{ }", sign("test-webhook-secret", "{}"))).toBe(false);
    expect(validWebhookSignature("{}", "")).toBe(false);
  });
});

describe("page text", () => {
  const find = (n: unknown, type: string): ReactElement<Record<string, unknown>>[] => Array.isArray(n) ? n.flatMap((x) => find(x, type)) : isValidElement<Record<string, unknown>>(n) ? [...(n.type === type ? [n] : []), ...find(n.props.children, type)] : [];
  it("never produces script links or raw HTML", () => {
    const out = Markdown({ text: "[x](javascript:alert(1)) <script>alert(1)</script> [ok](/legal/terms)" });
    expect(find(out, "script")).toHaveLength(0);
    expect(JSON.stringify(out)).not.toMatch(/"href":"javascript:/i);
  });
});
