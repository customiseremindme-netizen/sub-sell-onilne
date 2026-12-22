import { migrate } from "drizzle-orm/mysql2/migrator";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { coupons, creditLedger, db, emails, grants, licenseKeys, orderItems, orders, pool, products, users, variants } from "@/db";
import { blindIndex, decrypt, encrypt, randomCode } from "@/lib/crypto";
import { DAY } from "@/lib/format";
import { getMembership, getProduct, listProducts } from "@/lib/catalog";
import { runJobs } from "@/lib/jobs";
import { activeMembership, canDownload, cancelOrder, creditBalance, deliverManual, itemKeys, markPaid, placeOrder, quote, refundOrder, replaceKey, retryAwaitingStock, stockFor } from "@/lib/orders";
import { rateLimit } from "@/lib/ratelimit";
import { saveSettings } from "@/lib/settings";

let n = 0;
const person = async (x: Partial<typeof users.$inferInsert> = {}) => {
  const [{ insertId }] = await db.insert(users).values({ email: `u${++n}@example.com`, name: `User ${n}`, passwordHash: "x", referralCode: randomCode(8), emailVerifiedAt: new Date(), ...x });
  return (await db.select().from(users).where(eq(users.id, insertId)))[0]!;
};
const item = async (type: "file" | "key" | "manual" | "membership", v: Partial<typeof variants.$inferInsert> = {}, p: Partial<typeof products.$inferInsert> = {}) => {
  const [{ insertId: productId }] = await db.insert(products).values({ slug: `p${++n}`, name: `Product ${n}`, description: "", type, status: "active", ...p });
  const [{ insertId: id }] = await db.insert(variants).values({ productId, name: "Plan", pricePaise: 50000, ...v });
  return { id, productId };
};
const stock = (variantId: number, keys: string[]) => db.insert(licenseKeys).values(keys.map((k) => ({ variantId, valueEnc: encrypt(k), valueHash: blindIndex(k) })));
type U = Awaited<ReturnType<typeof person>>;
const buy = async (user: U, cart: [number, number][], o: { coupon?: string; useCredit?: boolean; activation?: Record<number, string> } = {}) => {
  const q = await quote(cart, user, { coupon: o.coupon, useCredit: o.useCredit });
  return placeOrder({ user, cart, coupon: o.coupon, useCredit: o.useCredit ?? false, provider: "demo", billing: { name: "A", phone: null, state: null, gstin: null }, activation: o.activation ?? {}, expectedTotal: q.total, ip: "1.1.1.1" });
};
const pay = (o: { id: number; total: number }, id = `pay_${o.id}`) => markPaid(o.id, { provider: "demo", paymentId: id, amountPaise: o.total });
const itemsOf = (id: number) => db.select().from(orderItems).where(eq(orderItems.orderId, id));
const one = async (id: number) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!;

beforeAll(() => migrate(db, { migrationsFolder: "./drizzle" }));
beforeEach(async () => {
  const [rows] = (await db.execute(sql`SHOW TABLES`)) as unknown as [Record<string, string>[]];
  for (const r of rows) { const t = Object.values(r)[0]!; if (!t.startsWith("__")) await db.execute(sql.raw(`TRUNCATE TABLE \`${t}\``)); }
  await saveSettings({});
});
afterAll(() => pool.end());

describe("paying and delivering", () => {
  it("delivers a key once, however often the payment is reported", async () => {
    const u = await person(), v = await item("key", { durationDays: 30 });
    await stock(v.id, ["AAA", "BBB"]);
    const o = await buy(u, [[v.id, 1]]);
    const r = await Promise.all(Array.from({ length: 6 }, () => pay(o)));
    expect(r.filter((x) => x === "paid")).toHaveLength(1);
    const [it0] = await itemsOf(o.id);
    expect(it0!.fulfilment).toBe("delivered");
    expect(await itemKeys(it0!.id)).toEqual(["AAA"]);
    expect((await one(o.id)).invoiceNo).toMatch(/^INV\/\d\d-\d\d\/00001$/);
  });

  it("never gives two buyers the same key when they pay at the same moment", async () => {
    const v = await item("key");
    await stock(v.id, Array.from({ length: 12 }, (_, i) => `K${i}`));
    const os = [];
    for (let i = 0; i < 12; i++) os.push(await buy(await person(), [[v.id, 1]]));
    await Promise.all(os.map((o) => pay(o)));
    const keys = (await Promise.all(os.map(async (o) => itemKeys((await itemsOf(o.id))[0]!.id)))).flat();
    expect(new Set(keys).size).toBe(12);
    expect(new Set((await db.select().from(orders)).map((o) => o.invoiceNo)).size).toBe(12);
  });

  it("holds stock for an unpaid order and frees it when that order closes", async () => {
    const u = await person(), v = await item("key");
    await stock(v.id, ["ONLY"]);
    const o = await buy(u, [[v.id, 1]]);
    expect((await stockFor([v.id])).get(v.id)).toBe(0);
    await expect(buy(await person(), [[v.id, 1]])).rejects.toThrow();
    await cancelOrder(o.id);
    expect((await stockFor([v.id])).get(v.id)).toBe(1);
  });

  it("waits for stock and then delivers by itself", async () => {
    const v = await item("key");
    await stock(v.id, ["ONE"]);
    const o = await buy(await person(), [[v.id, 1]]);
    await db.delete(licenseKeys);
    await pay(o);
    expect((await itemsOf(o.id))[0]!.fulfilment).toBe("awaiting_stock");
    await stock(v.id, ["LATE"]);
    expect(await retryAwaitingStock(v.id)).toBe(1);
    expect(await itemKeys((await itemsOf(o.id))[0]!.id)).toEqual(["LATE"]);
  });

  it("does not deliver when the amount is wrong", async () => {
    const v = await item("file"), o = await buy(await person(), [[v.id, 1]]);
    expect(await markPaid(o.id, { provider: "razorpay", paymentId: "p", amountPaise: 100 })).toBe("mismatch");
    expect(await one(o.id)).toMatchObject({ status: "review", paidAt: null });
    expect(await db.select().from(grants)).toHaveLength(0);
  });

  it("delivers when the money arrives after the order was closed", async () => {
    const u = await person(), v = await item("file"), o = await buy(u, [[v.id, 1]]);
    await cancelOrder(o.id);
    expect(await pay(o)).toBe("paid");
    expect(await canDownload(u.id, v.productId)).toBe(true);
  });

  it("refuses a total that changed since the page loaded", async () => {
    const u = await person(), v = await item("file");
    await expect(placeOrder({ user: u, cart: [[v.id, 1]], useCredit: false, provider: "demo", billing: { name: "A", phone: null, state: null, gstin: null }, activation: {}, expectedTotal: 1, ip: "" })).rejects.toThrow(/changed/);
  });

  it("asks for activation details, then stores what the team sends encrypted", async () => {
    const u = await person(), v = await item("manual", { durationDays: 30 }, { activationPrompt: "Your email" });
    await expect(buy(u, [[v.id, 1]])).rejects.toThrow(/Your email/);
    const o = await buy(u, [[v.id, 1]], { activation: { [v.id]: "me@example.com" } });
    await pay(o);
    const [it0] = await itemsOf(o.id);
    expect(it0).toMatchObject({ fulfilment: "awaiting_manual", activationInput: "me@example.com" });
    await deliverManual(it0!.id, "Done, sign in now");
    const [it1] = await itemsOf(o.id);
    expect(it1!.fulfilment).toBe("delivered");
    expect(it1!.deliveryEnc).not.toContain("Done");
    expect(decrypt(it1!.deliveryEnc!)).toBe("Done, sign in now");
  });

  it("replaces a faulty key and retires the old one", async () => {
    const v = await item("key");
    await stock(v.id, ["BAD"]);
    const o = await buy(await person(), [[v.id, 1]]);
    await pay(o);
    const id = (await itemsOf(o.id))[0]!.id;
    await expect(replaceKey(id)).rejects.toThrow(/stock/);
    expect(await itemKeys(id)).toEqual(["BAD"]); // rolled back, the buyer still has a key
    await stock(v.id, ["GOOD"]);
    await replaceKey(id);
    expect(await itemKeys(id)).toEqual(["GOOD"]);
  });
});

describe("supplier cost stays private", () => {
  it("is recorded on the sale but left out of what the shop shows", async () => {
    const v = await item("file", { costPaise: 31337 }), o = await buy(await person(), [[v.id, 1]]);
    expect((await itemsOf(o.id))[0]!.costPaise).toBe(31337);
    expect(JSON.stringify(await listProducts())).not.toMatch(/cost|31337/i);
  });
});

describe("supplier notes stay private", () => {
  it("are left out of every product the shop reads", async () => {
    await item("manual", { costPaise: 12345 }, { supplierNote: "SECRET-SUPPLIER", access: "number" });
    await item("membership", { costPaise: 12345 }, { supplierNote: "SECRET-SUPPLIER" });
    const [p] = await listProducts();
    const seen = JSON.stringify([await listProducts(), await getProduct(p!.slug), await getMembership()]);
    expect(seen).toContain("number");
    expect(seen).not.toMatch(/SECRET-SUPPLIER|12345|costPaise|supplierNote/);
  });
});

describe("combo offer", () => {
  const three = async () => Promise.all([item("manual", { pricePaise: 10000 }), item("manual", { pricePaise: 20000 }), item("manual", { pricePaise: 30000 })]);
  it("needs different products, and is off until it is switched on", async () => {
    const u = await person(), [a, b, c] = await three();
    expect((await quote([[a.id, 1], [b.id, 1], [c.id, 1]], u)).discount).toBe(0);
    await saveSettings({ comboPercent: 10, comboMin: 3 });
    const [{ insertId: other }] = await db.insert(variants).values({ productId: a.productId, name: "Other plan", pricePaise: 5000 });
    expect((await quote([[a.id, 1], [other, 1], [b.id, 1]], u)).discount).toBe(0);
    const q = await quote([[a.id, 1], [b.id, 1], [c.id, 1]], u);
    expect([q.discount, q.total]).toEqual([6000, 54000]);
    const o = await buy(u, [[a.id, 1], [b.id, 1], [c.id, 1]]);
    expect((await one(o.id)).discountPaise).toBe(6000);
  });
  it("does not add up with a code or a friend's invite", async () => {
    await saveSettings({ comboPercent: 5, comboMin: 3, referralEnabled: true, referralDiscountPercent: 10 });
    const friend = await person(), [a, b, c] = await three(), cart: [number, number][] = [[a.id, 1], [b.id, 1], [c.id, 1]];
    await db.insert(coupons).values({ code: "ONE", type: "percent", value: 1 });
    expect((await quote(cart, await person(), { coupon: "ONE" })).discount).toBe(600);
    expect((await quote(cart, await person({ referredById: friend.id }))).discount).toBe(6000);
  });
});

describe("buying without an account", () => {
  it("shows a visitor the same total they are charged once their account exists", async () => {
    await saveSettings({ referralEnabled: true, referralDiscountPercent: 10 });
    const friend = await person(), v = await item("manual", { pricePaise: 44900, comparePaise: 149900 });
    const before = await quote([[v.id, 1]], null, { referrerId: friend.id });
    const after = await quote([[v.id, 1]], await person({ referredById: friend.id, hasPassword: false }));
    expect(before.discount).toBe(4490);
    expect([after.total, after.discount, after.saved]).toEqual([before.total, before.discount, 105000]);
    expect((await quote([[v.id, 1]], null)).discount).toBe(0);
  });
});

describe("codes, credit and referrals", () => {
  it("cannot use a single-use code twice, even at the same moment", async () => {
    const v = await item("file");
    await db.insert(coupons).values({ code: "ONCE", type: "percent", value: 10, usageLimit: 1 });
    const us = await Promise.all([person(), person(), person()]);
    const r = await Promise.allSettled(us.map((u) => buy(u, [[v.id, 1]], { coupon: "ONCE" })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });

  it("cannot spend the same store credit twice", async () => {
    const u = await person(), v = await item("file"), w = await item("file");
    await db.insert(creditLedger).values({ userId: u.id, amountPaise: 50000, reason: "Gift" });
    const r = await Promise.allSettled([buy(u, [[v.id, 1]], { useCredit: true }), buy(u, [[w.id, 1]], { useCredit: true })]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await creditBalance(u.id)).toBe(0);
  });

  it("pays in full with credit and returns credit when an order is cancelled", async () => {
    const u = await person(), v = await item("file"), w = await item("file");
    await db.insert(creditLedger).values({ userId: u.id, amountPaise: 60000, reason: "Gift" });
    const o = await buy(u, [[v.id, 1]], { useCredit: true });
    expect(o.paid).toBe(true);
    expect(await canDownload(u.id, v.productId)).toBe(true);
    const p = await buy(u, [[w.id, 1]], { useCredit: true });
    expect(p.total).toBe(40000);
    expect(await creditBalance(u.id)).toBe(0);
    await cancelOrder(p.id);
    expect(await creditBalance(u.id)).toBe(10000);
  });

  it("rewards the friend once and takes the reward back on a full refund", async () => {
    await saveSettings({ referralEnabled: true, referralDiscountPercent: 10, referralRewardPaise: 10000, referralMinOrderPaise: 29900 });
    const ref = await person(), u = await person({ referredById: ref.id }), v = await item("file");
    const o = await buy(u, [[v.id, 1]]);
    expect(o.total).toBe(45000);
    await pay(o);
    expect(await creditBalance(ref.id)).toBe(10000);
    const again = await buy(u, [[(await item("file")).id, 1]]);
    expect(again.total).toBe(50000);
    await refundOrder(o.id, { money: 45000, credit: 0, revoke: true });
    expect(await creditBalance(ref.id)).toBe(0);
    expect(await canDownload(u.id, v.productId)).toBe(false);
  });
});

describe("refunds", () => {
  it("cannot return more than was paid, and books the gateway's own notice once", async () => {
    const v = await item("file"), o = await buy(await person(), [[v.id, 1]]);
    await expect(refundOrder(o.id, { money: 100, credit: 0, revoke: false })).rejects.toThrow(/paid/);
    await pay(o);
    let sent = 0;
    await refundOrder(o.id, { money: 20000, credit: 0, revoke: false, send: async () => { sent++; } });
    expect(await refundOrder(o.id, { money: 0, credit: 0, revoke: false, gatewayTotal: 20000 })).toBe(false);
    await expect(refundOrder(o.id, { money: 30001, credit: 0, revoke: false, send: async () => { sent++; } })).rejects.toThrow(/At most/);
    expect(sent).toBe(1);
    expect(await one(o.id)).toMatchObject({ status: "partially_refunded", refundedPaise: 20000 });
  });
  it("records nothing when the gateway refuses", async () => {
    const v = await item("file"), o = await buy(await person(), [[v.id, 1]]);
    await pay(o);
    await expect(refundOrder(o.id, { money: o.total, credit: 0, revoke: true, send: async () => { throw new Error("declined"); } })).rejects.toThrow();
    expect(await one(o.id)).toMatchObject({ status: "paid", refundedPaise: 0 });
  });
});

describe("subscriptions and automation", () => {
  it("adds a renewal after the current period", async () => {
    const u = await person(), v = await item("membership", { durationDays: 30 });
    await pay(await buy(u, [[v.id, 1]]));
    await pay(await buy(u, [[v.id, 1]]));
    const m = await activeMembership(u.id);
    expect(Math.round((m!.endsAt!.getTime() - Date.now()) / DAY)).toBe(60);
  });

  it("opens included downloads to members only while they are members", async () => {
    const u = await person(), m = await item("membership", { durationDays: 30 }), f = await item("file", {}, { inMembership: true }), other = await item("file");
    expect(await canDownload(u.id, f.productId)).toBe(false);
    await pay(await buy(u, [[m.id, 1]]));
    expect(await canDownload(u.id, f.productId)).toBe(true);
    expect(await canDownload(u.id, other.productId)).toBe(false);
    await db.update(grants).set({ endsAt: new Date(Date.now() - 1000) });
    expect(await canDownload(u.id, f.productId)).toBe(false);
  });

  it("reminds once per stage, ends plans on time and closes unpaid orders", async () => {
    const u = await person(), v = await item("membership", { durationDays: 30 });
    await pay(await buy(u, [[v.id, 1]]));
    const mails = async () => (await db.select().from(emails).where(eq(emails.to, u.email))).filter((e) => /ends on|has ended/.test(e.subject)).map((e) => e.subject.includes("ended") ? "ended" : "reminder");
    await db.update(grants).set({ endsAt: new Date(Date.now() + 6 * DAY), startsAt: new Date(Date.now() - 24 * DAY) });
    await runJobs(); await runJobs();
    expect(await mails()).toEqual(["reminder"]);
    await db.update(grants).set({ endsAt: new Date(Date.now() + DAY / 2) });
    await runJobs(); await runJobs();
    expect(await mails()).toEqual(["reminder", "reminder"]);
    await db.update(grants).set({ endsAt: new Date(Date.now() - 1000) });
    const o = await buy(u, [[(await item("file")).id, 1]]);
    await db.update(orders).set({ createdAt: new Date(Date.now() - DAY), expiresAt: new Date(Date.now() - 1000) }).where(eq(orders.id, o.id));
    expect((await runJobs()).ok).toBe(true);
    expect(await mails()).toEqual(["reminder", "reminder", "ended"]);
    expect((await one(o.id)).status).toBe("cancelled");
  });

  it("limits repeated attempts", async () => {
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await rateLimit("t", 3, 60));
    expect(r).toEqual([true, true, true, false]);
  });
});
