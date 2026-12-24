import { find } from "@/lib/search";
import { zMobile } from "@/lib/form";
import { csvCell, csvRow, parseCsv, readSheet } from "@/lib/sheet";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { blindIndex, checkTotp, decrypt, encrypt, hashPassword, totpAt, verifyPassword } from "@/lib/crypto";
import { Markdown } from "@/lib/markdown";
import { afterOffer, couponDiscount, GSTIN_RE, splitGst, totals } from "@/lib/pricing";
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

describe("offers", () => {
  it("shows when an offer sells a plan for less than it costs", () => {
    const v = { pricePaise: 33900, costPaise: 30000 };
    expect(afterOffer(v, { percent: 0 })).toBe(3900);
    expect(afterOffer(v, { percent: 10 })).toBe(510);
    expect(afterOffer(v, { percent: 5, rewardPaise: 2500, minPaise: 29900 })).toBe(-295);
    expect(afterOffer(v, { percent: 5, rewardPaise: 2500, minPaise: 40000 })).toBe(2205);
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

describe("product spreadsheet", () => {
  const head = "product,plan,price,official_price,supplier_cost,about\r\n";
  it("reads quotes, line breaks, rupee signs and semicolons", () => {
    expect(parseCsv('\ufeffa,b\r\n"x, ""y""","1\n2"\r\n\r\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    const { rows, errors } = readSheet(head + 'SonyLIV,1 year,"₹1,449.50",,199,"- one\n- two"');
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ slug: "sonyliv", price: 144950, supplier_cost: 19900, about: "- one\n- two" });
    expect(rows[0]!.official_price).toBeUndefined();
  });
  it("names the row of every mistake", () => {
    expect(readSheet("product,plan\nA,B").errors[0]).toContain("price");
    const { errors } = readSheet(head + "Zee,1 year,free,,,\nZee,1 year,10,,,\nzee,1 YEAR,10,,,\nZee,2 years,-5,,,");
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/^Row 2: price/);
    expect(errors[1]).toMatch(/^Row 4: .*twice/);
    expect(errors[2]).toMatch(/^Row 5: price/);
  });
  it("cannot smuggle a formula, and reads back what it wrote", () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-5)).toBe('"-5"');
    const cells = ["Plan", "1 year", "10", "", "", "- a\n- b, \"c\""];
    expect(readSheet(head + csvRow(cells)).rows[0]!.about).toBe("- a\n- b, \"c\"");
  });
});

describe("mobile numbers", () => {
  it("accepts common spellings and refuses the rest", () => {
    for (const x of ["9876543210", "+91 98765 43210", "0987-654-3210", "919876543210"]) expect(zMobile.parse(x)).toBe("9876543210");
    for (const x of ["", "12345", "1234567890", "98765432101", "me@example.com"]) expect(zMobile.safeParse(x).success).toBe(false);
  });
});

describe("search", () => {
  const plans = [
    { name: "SonyLIV", category: "Streaming", tagline: "Live sport, shows and films, added to your own mobile number." }, { name: "Amazon Prime", category: "Streaming", tagline: "One year of Prime on your own Amazon account: delivery, video, music and reading." },
    { name: "FanCode", category: "Sports", tagline: "Live cricket, football and motorsport on your own mobile number." }, { name: "ChatGPT, 1 month", category: "AI and work", tagline: "A code for one month of a paid ChatGPT plan on your own account." },
    { name: "ZEE5", category: "Streaming", tagline: "Films, series and TV shows in many Indian languages, on your own number." }, { name: "Google One 100 GB", category: "Cloud and VPN", tagline: "100 GB for Google Photos, Drive and Gmail, on your own Google account." },
    { name: "hoichoi", category: "Streaming", tagline: "Bengali films and series on your own mobile number." }, { name: "Gaana Plus", category: "Music", tagline: "A year of music without ads, on your own mobile number." },
    { name: "ShemarooMe", category: "Streaming", tagline: "Classic Hindi and Gujarati films and shows for a year, on your own number." }, { name: "Surfshark VPN", category: "Cloud and VPN", tagline: "A code for two months of private browsing in your own Surfshark app." },
    { name: "Thyrocare Basic Package 2", category: "Health", tagline: "A coupon for a Thyrocare blood test package that you book yourself." }, { name: "LinkedIn Premium Career", category: "Learning", tagline: "Three months of LinkedIn Premium Career on your own profile." },
  ];
  const top = (q: string) => find(q, plans).hits[0]?.name, names = (q: string) => find(q, plans).hits.map((x) => x.name);
  it.each([
    ["sony liv", "SonyLIV"], ["Sony LIV premium 6 months", "SonyLIV"], ["sonylive", "SonyLIV"], ["soni liv", "SonyLIV"], ["zee 5", "ZEE5"], ["zee5 1 year", "ZEE5"], ["hoi choi", "hoichoi"], ["hoichoy", "hoichoi"], ["gana", "Gaana Plus"], ["shemaru", "ShemarooMe"], ["surf shark", "Surfshark VPN"], ["vpn", "Surfshark VPN"],
    ["chat gpt", "ChatGPT, 1 month"], ["chatgtp", "ChatGPT, 1 month"], ["gpt", "ChatGPT, 1 month"], ["prime video", "Amazon Prime"], ["amazon", "Amazon Prime"], ["google drive", "Google One 100 GB"], ["100gb", "Google One 100 GB"], ["linkdin", "LinkedIn Premium Career"], ["premium", "LinkedIn Premium Career"], ["fan code", "FanCode"], ["blood test", "Thyrocare Basic Package 2"], ["songs", "Gaana Plus"], ["bangla movies", "hoichoi"], ["cricket", "FanCode"], ["buy sonyliv subscription online", "SonyLIV"],
  ])("finds %s", (q, name) => expect(top(q)).toBe(name));
  it("lists everything that fits an everyday word", () => expect(names("movies").sort()).toEqual(["SonyLIV", "ShemarooMe", "ZEE5", "hoichoi"].sort()));
  it("finds nothing for what we do not sell", () => { for (const q of ["netflix", "netflix subscription", "youtube premium", "spotify", "canva pro", "", "   ", "?!", "नेटफ्लिक्स"]) expect(names(q), q).toEqual([]); });
  it("says when a plan fits only part of the search", () => { expect(find("netflix and amazon prime", plans)).toMatchObject({ exact: false, hits: [{ name: "Amazon Prime" }] }); expect(find("amazon prime", plans).exact).toBe(true); });
  it("stays quick with a long search and many plans", () => { const many = Array.from({ length: 500 }, (_, i) => ({ ...plans[i % plans.length]!, name: `${plans[i % plans.length]!.name} ${i}` })), t = performance.now(); find("a".repeat(5000) + " sony liv gaana hoichoi", many); find("shemaro prime cricket", many); expect(performance.now() - t).toBeLessThan(400); });
});
