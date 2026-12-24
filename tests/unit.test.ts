import { find } from "@/lib/search";
import { zMobile } from "@/lib/form";
import { csvCell, csvRow, parseCsv, readSheet } from "@/lib/sheet";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { blindIndex, checkTotp, decrypt, encrypt, hashPassword, totpAt, verifyPassword } from "@/lib/crypto";
import { Markdown } from "@/lib/markdown";
import { afterOffer, couponDiscount, GSTIN_RE, splitGst, totals } from "@/lib/pricing";
import { signedBy } from "@/lib/razorpay";
import { cartText } from "@/lib/pay";
import { picture, pictureText } from "@/lib/share";
import { orderSteps } from "@/lib/steps";
import { fitName } from "@/components/Art";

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
    expect(signedBy("test-key-secret", "order_1|pay_1", sign("test-key-secret", "order_1|pay_1"))).toBe(true);
    expect(signedBy("test-key-secret", "order_1|pay_2", sign("test-key-secret", "order_1|pay_1"))).toBe(false);
    expect(signedBy("test-webhook-secret", "{}", sign("test-webhook-secret", "{}"))).toBe(true);
    expect(signedBy("test-webhook-secret", "{ }", sign("test-webhook-secret", "{}"))).toBe(false);
    expect(signedBy("test-webhook-secret", "{}", "")).toBe(false);
    expect(signedBy("", "{}", sign("", "{}"))).toBe(false);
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

describe("progress of an order", () => {
  const at = new Date("2026-12-24T06:30:00Z"), paid = { status: "paid" as const, createdAt: at, paidAt: at };
  const now = (l: ReturnType<typeof orderSteps>) => l.find((s) => s.state === "now");
  it("shows what the customer is waiting for", () => {
    expect(now(orderSteps({ status: "review", createdAt: at, paidAt: null, utr: "612345678901" }, []))).toMatchObject({ title: "Checking your payment", text: expect.stringContaining("612345678901") });
    expect(now(orderSteps({ status: "pending", createdAt: at, paidAt: null }, []))?.title).toBe("Waiting for your bank");
    expect(now(orderSteps(paid, [{ fulfilment: "awaiting_manual", when: "Within 24 hours" }]))).toMatchObject({ title: "Getting it ready", text: "Usually within 24 hours" });
  });
  it("counts what is ready and names a time only when it fits everything that is left", () => {
    const wait = { fulfilment: "awaiting_manual" as const };
    expect(now(orderSteps(paid, [{ fulfilment: "delivered" }, { ...wait, when: "Within 2 hours" }]))?.text).toBe("1 of 2 ready, usually within 2 hours");
    expect(now(orderSteps(paid, [{ ...wait, when: "Within 2 hours" }, { ...wait, when: "Within 24 hours" }]))?.text).toBeUndefined();
  });
  it("has nothing to show once all is delivered, refunded or cancelled", () => {
    expect(orderSteps(paid, [{ fulfilment: "delivered" }])).toEqual([]);
    expect(orderSteps({ ...paid, status: "refunded" }, [{ fulfilment: "awaiting_manual" }])).toEqual([]);
    expect(orderSteps({ status: "cancelled", createdAt: at, paidAt: null }, [{ fulfilment: "pending" }])).toEqual([]);
  });
});

describe("sharing", () => {
  const plan = (pricePaise: number, comparePaise: number | null = null) => ({ name: "1 year", pricePaise, comparePaise, durationDays: 365 });
  const p = { slug: "hoichoi", name: "hoichoi", type: "manual" as const, accent: "indigo", image: null, cat: "streaming", variants: [plan(54900, 99900), plan(34900)] }, s = { storeName: "SubSell" };
  it("shows the cheapest plan and gets a new address when the price changes", () => {
    expect(pictureText(p, s)).toMatchObject({ price: "₹349", was: "", from: true, term: "1 year" });
    expect(pictureText({ ...p, variants: [plan(54900, 99900)] }, s)).toMatchObject({ price: "₹549", was: "₹999", from: false });
    expect(picture(p, s).url).toMatch(/^\/share\/hoichoi\?v=[0-9a-f]{8}$/);
    expect(picture({ ...p, variants: [plan(49900)] }, s).url).not.toBe(picture(p, s).url);
  });
  it("leaves out signs the picture cannot draw", () => expect(pictureText({ ...p, name: "Prime 🎬 प्राइम  Video" }, s).name).toBe("Prime Video"));
  it("keeps long names inside the card", () => {
    for (const name of ["hoichoi", "Amazon Prime Video", "Google One 100 GB", "Thyrocare Basic Package 2 for the whole family", "Supercalifragilisticexpialidocious"]) {
      const { lines, size } = fitName(name, 17, 26);
      expect(lines.join(" ")).toBe(name);
      expect(size * lines.length).toBeLessThanOrEqual(26.01);
      expect(Math.max(...lines.map((l) => l.length)) * size * 0.545).toBeLessThanOrEqual(84.01);
    }
  });
  it("writes the cart as a message", () => expect(cartText([{ product: { name: "hoichoi" }, variant: { name: "1 year" }, qty: 1 }, { product: { name: "Gaana Plus" }, variant: { name: "1 month" }, qty: 2 }])).toBe("Hi, I would like to order:\n- hoichoi, 1 year\n- Gaana Plus, 1 month (2 of these)"));
});
