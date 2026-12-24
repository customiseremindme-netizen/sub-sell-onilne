"use server";
import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { ACCENTS } from "@/components/Art";
import { categories, coupons, creditLedger, db, emails, faqs, grants, licenseKeys, orderItems, orders, pages, productFiles, products, reviews, ticketMessages, tickets, users, variants, type ProductType } from "@/db";
import { audit, issueToken, requireStaff, signOutEverywhere } from "@/lib/auth";
import { clearWanted } from "@/lib/catalog";
import { blindIndex, encrypt, randomCode } from "@/lib/crypto";
import { UNFINISHED } from "@/lib/delivery";
import { APP_URL } from "@/lib/env";
import { done, fail, guard, parse, zCheck, zDateOpt, zEmail, zId, zIntOpt, zName, zOpt, zRupees, zRupeesOpt, type FormState } from "@/lib/form";
import { addDays, day, INDIAN_STATES, rupees, slugify } from "@/lib/format";
import { runJobs } from "@/lib/jobs";
import { flushEmails, queueEmail } from "@/lib/mail";
import { cancelOrder, creditBalance, deliverManual, markPaid, refundOrder, replaceKey, retryAwaitingStock, UserError } from "@/lib/orders";
import { GSTIN_RE } from "@/lib/pricing";
import { duplicate, moveEmail } from "@/lib/confirm";
import { emailWorks, razorpay, smtp } from "@/lib/connect";
import { refundRzp } from "@/lib/razorpay";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";
import { readSheet } from "@/lib/sheet";
import { deleteStored, saveImage } from "@/lib/storage";

// ---- Orders -------------------------------------------------------------------------------------

/** These actions remove their own form from the page, so the page itself shows the result. */
const told = (number: string, what: string) => redirect(`/admin/orders/${number}?done=${what}`);

async function order(fd: FormData) {
  const [o] = await db.select().from(orders).where(eq(orders.number, String(fd.get("number")))).limit(1);
  return o;
}

export async function approvePayment(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const o = await order(fd);
    if (!o || o.paidAt || !["pending", "review", "cancelled"].includes(o.status)) return fail("This order is not waiting for payment.");
    const reference = String(fd.get("reference") || o.utr || "").trim().slice(0, 60);
    if (!reference) return fail("Please check the highlighted fields.", { reference: "Enter the bank or UPI reference you matched." });
    const [used] = await db.select({ n: orders.number }).from(orders).where(and(eq(orders.provider, "upi"), eq(orders.providerPaymentId, reference), ne(orders.id, o.id))).limit(1);
    if (used) return fail(`That reference was already used for order ${used.n}.`);
    await markPaid(o.id, { provider: "upi", paymentId: reference, amountPaise: o.totalPaise });
    await audit(me, "order.approve", `${o.number}, ${rupees(o.totalPaise)}, reference ${reference}`);
    after(() => flushEmails());
    revalidatePath("/admin", "layout");
    return told(o.number, "approved");
  });
}

export async function rejectOrder(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const o = await order(fd);
    if (!o || !(await cancelOrder(o.id))) return fail("Only unpaid orders can be cancelled.");
    await db.update(orders).set({ utr: null }).where(eq(orders.id, o.id));
    await audit(me, "order.cancel", o.number);
    await queueEmail({ to: o.email, subject: `Order ${o.number} was cancelled`, heading: "We could not find your payment", lines: ["Your order was cancelled because we could not match a payment to it. If you did pay, reply with a screenshot and we will sort it out."], cta: { label: "Contact support", path: `/support?topic=payment&order=${o.number}` } });
    after(() => flushEmails());
    revalidatePath("/admin", "layout");
    return told(o.number, "cancelled");
  });
}

export async function deliverItem(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const f = parse(z.object({ itemId: zId, note: z.string().trim().min(3, "Add the details the customer needs.").max(5000).refine((s) => !UNFINISHED.test(s), "Replace the line in capitals with the real link or code first.") }), fd);
    if (f.bad) return f.bad;
    await deliverManual(f.data.itemId, f.data.note);
    await audit(me, "item.deliver", `Item ${f.data.itemId}`);
    after(() => flushEmails());
    revalidatePath("/admin", "layout");
    return done((await emailWorks()) ? "Delivered. The customer has been emailed." : "Delivered. It shows in the customer's order now. Email is not connected, so tell them on WhatsApp or by phone.");
  });
}

export async function replaceItemKey(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const id = Number(fd.get("itemId"));
    await replaceKey(id);
    await audit(me, "item.replace", `Item ${id}`);
    after(() => flushEmails());
    revalidatePath("/admin", "layout");
    return done("A new key was sent and the old one is marked as used up.");
  });
}

export async function refund(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const f = parse(z.object({ number: z.string(), money: zRupeesOpt, credit: zRupeesOpt, revoke: zCheck.default(false) }), fd);
    if (f.bad) return f.bad;
    const o = await order(fd);
    if (!o) return fail("Order not found.");
    const money = f.data.money ?? 0;
    if (money && o.provider === "razorpay" && !(await razorpay()).ready) return fail("Razorpay is not connected, so this cannot be refunded from here.");
    await refundOrder(o.id, { money, credit: f.data.credit ?? 0, revoke: f.data.revoke, send: async (x) => { if (money && x.provider === "razorpay") await refundRzp(x.providerPaymentId!, money, `${x.number}-${x.refundedPaise + money}`); } });
    await audit(me, "order.refund", `${o.number}: ${rupees(money)} money, ${rupees(f.data.credit ?? 0)} credit${f.data.revoke ? ", access ended" : ""}`);
    after(() => flushEmails());
    revalidatePath("/admin", "layout");
    return told(o.number, money && o.provider === "upi" ? "refunded-upi" : "refunded");
  });
}

// ---- Products -----------------------------------------------------------------------------------

const Product = z.object({
  id: z.coerce.number().int().min(0).default(0), name: z.string().trim().min(2, "Enter a name.").max(120), slug: z.string().trim().max(120).optional(), tagline: z.string().trim().max(200), description: z.string().trim().max(20000),
  type: z.enum(["file", "key", "manual", "membership"]), categoryId: zIntOpt(1, 1e9), accent: z.string().max(16), status: z.enum(["draft", "active", "archived"]), featured: zCheck.default(false), inMembership: zCheck.default(false), activationPrompt: zOpt(160),
  access: z.enum(["", "number", "email", "link", "code"]).default("").transform((s) => s || null), deliveryTime: zOpt(60), howTo: zOpt(10000), important: zOpt(10000), supplierNote: zOpt(500),
});

export async function saveProduct(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const f = parse(Product, fd);
    if (f.bad) return f.bad;
    const { id, ...v } = f.data;
    const values = { ...v, slug: slugify(v.slug || v.name) || `product-${Date.now()}`, activationPrompt: v.type === "manual" ? v.activationPrompt : null, access: v.type === "manual" ? v.access : null, inMembership: v.type === "file" && v.inMembership, updatedAt: new Date() };
    const image = fd.get("image");
    let name: string | undefined;
    if (image instanceof File && image.size) { try { name = await saveImage(image); } catch (e) { return fail("Please check the highlighted fields.", { image: (e as Error).message }); } }
    let pid = id;
    try {
      if (id) {
        const [old] = await db.select().from(products).where(eq(products.id, id)).limit(1);
        if (!old) return fail("Product not found.");
        if (old.type !== v.type) {
          const [s] = await db.select({ n: count() }).from(orderItems).where(eq(orderItems.productId, id));
          if (s!.n) return fail("Please check the highlighted fields.", { type: "This product already has orders, so how it is delivered cannot change. Create a new product instead." });
        }
        if (v.status === "active" && !(await ready(id, v.type))) return fail(NOT_READY[v.type]);
        await db.update(products).set({ ...values, ...(name || fd.get("removeImage") ? { image: name ?? null } : {}) }).where(eq(products.id, id));
        if (old.image && (name || fd.get("removeImage"))) await deleteStored("images", old.image);
      } else {
        const [r] = await db.insert(products).values({ ...values, status: "draft", image: name });
        pid = r.insertId;
      }
    } catch (e) {
      if (name) await deleteStored("images", name);
      if (duplicate(e)) return fail("Please check the highlighted fields.", { slug: "Another product uses this web address." });
      throw e;
    }
    await audit(me, id ? "product.update" : "product.create", v.name);
    revalidatePath("/", "layout");
    if (!id) redirect(`/admin/products/${pid}?new=1`);
    return done();
  });
}

/** Shows or hides a product from the list, without opening it. */
export async function setProductStatus(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const [p] = await db.select().from(products).where(eq(products.id, Number(fd.get("id")) || 0)).limit(1);
    if (!p) return fail("Product not found.");
    const status = fd.get("show") ? "active" : "draft";
    if (status === "active" && !(await ready(p.id, p.type))) return fail(NOT_READY[p.type]);
    await db.update(products).set({ status, updatedAt: new Date() }).where(eq(products.id, p.id));
    await audit(me, status === "active" ? "product.show" : "product.hide", p.name);
    revalidatePath("/", "layout");
    return done(status === "active" ? "Now in the shop." : "Hidden.");
  });
}

export async function forgetSearches(_: FormState) {
  return guard(async () => {
    const me = await requireStaff("admin");
    await clearWanted();
    await audit(me, "searches.clear");
    revalidatePath("/admin/products");
    return done("List cleared.");
  });
}

/** Adds or updates products from a spreadsheet, all or nothing. An empty cell leaves what is already there. */
export async function importProducts(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) return fail("Please check the highlighted fields.", { file: "Choose a CSV file." });
    if (file.size > 1_000_000) return fail("Please check the highlighted fields.", { file: "The file is larger than 1 MB." });
    const { rows, errors } = readSheet(await file.text());
    for (const r of rows) if (r.colour && !(r.colour in ACCENTS)) errors.push(`Row ${r.line}: colour must be one of ${Object.keys(ACCENTS).join(", ")}.`);
    if (errors.length) return fail(`Nothing was imported. ${errors.slice(0, 6).join(" ")}${errors.length > 6 ? ` And ${errors.length - 6} more.` : ""}`);
    if (!rows.length) return fail("The file has no products in it.");
    const n = { products: 0, plans: 0, updated: 0 };
    await db.transaction(async (tx) => {
      const cats = new Map((await tx.select().from(categories)).map((c) => [c.name.toLowerCase(), c.id]));
      let place = cats.size;
      for (const slug of new Set(rows.map((r) => r.slug))) {
        const mine = rows.filter((r) => r.slug === slug);
        const pick = <K extends keyof (typeof mine)[number]>(k: K) => mine.find((r) => r[k] !== undefined)?.[k];
        const cat = pick("category");
        if (cat && !cats.has(cat.toLowerCase())) { const [c] = await tx.insert(categories).values({ name: cat, slug: slugify(cat), sort: place++ }); cats.set(cat.toLowerCase(), c.insertId); }
        const values = Object.fromEntries(Object.entries({ categoryId: cat && cats.get(cat.toLowerCase()), tagline: pick("summary"), access: pick("access"), deliveryTime: pick("delivery_time"), activationPrompt: pick("ask_buyer"), accent: pick("colour"), description: pick("about"), howTo: pick("how_to"), important: pick("important"), supplierNote: pick("supplier_note"), status: pick("status") }).filter(([, v]) => v !== undefined)) as Partial<typeof products.$inferInsert>;
        const [old] = await tx.select().from(products).where(eq(products.slug, slug)).limit(1);
        const type = pick("type");
        if (old && type && type !== old.type) throw new UserError(`Row ${mine[0]!.line}: ${old.name} is already sold as "${old.type}". Its type cannot change here.`);
        if (!old && values.status === "active" && type === "file") throw new UserError(`Row ${mine[0]!.line}: import downloads as draft, then add their files.`);
        let id = old?.id;
        if (old) await tx.update(products).set({ ...values, updatedAt: new Date() }).where(eq(products.id, old.id));
        else { const [p] = await tx.insert(products).values({ description: "", ...values, slug, name: mine[0]!.product, type: type ?? "manual", status: values.status ?? "draft" }); id = p.insertId; n.products++; }
        const plans = await tx.select().from(variants).where(eq(variants.productId, id!));
        for (const r of mine) {
          const have = plans.find((v) => v.name.toLowerCase() === r.plan.toLowerCase());
          const plan = Object.fromEntries(Object.entries({ pricePaise: r.price, comparePaise: r.official_price, costPaise: r.supplier_cost, durationDays: r.days, warrantyDays: r.warranty_days, maxPerOrder: r.most_per_order }).filter(([, v]) => v !== undefined)) as { pricePaise: number };
          if (have) { await tx.update(variants).set(plan).where(eq(variants.id, have.id)); n.updated++; }
          else { await tx.insert(variants).values({ ...plan, productId: id!, name: r.plan, sort: plans.length + mine.indexOf(r) }); n.plans++; }
        }
      }
    });
    await audit(me, "products.import", `${n.products} new products, ${n.plans} new plans, ${n.updated} plans updated`);
    revalidatePath("/", "layout");
    return done(`Imported. ${n.products} new products, ${n.plans} new plans and ${n.updated} updated plans.`);
  });
}

const NOT_READY: Record<ProductType, string> = { file: "Add at least one plan and one file before you publish.", key: "Add at least one plan before you publish.", manual: "Add at least one plan before you publish.", membership: "Add at least one plan before you publish." };
async function ready(id: number, type: ProductType) {
  const [v] = await db.select({ n: count() }).from(variants).where(and(eq(variants.productId, id), eq(variants.active, true)));
  if (!v!.n) return false;
  if (type !== "file") return true;
  const [x] = await db.select({ n: count() }).from(productFiles).where(eq(productFiles.productId, id));
  return x!.n > 0;
}

export async function saveVariant(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const f = parse(z.object({ id: z.coerce.number().int().min(0).default(0), productId: zId, name: z.string().trim().min(1, "Name this plan.").max(80), pricePaise: zRupees, comparePaise: zRupeesOpt, costPaise: zRupeesOpt, durationDays: zIntOpt(1, 3650), warrantyDays: zIntOpt(0, 3650), maxPerOrder: z.coerce.number().int().min(1).max(50).default(1), sort: z.coerce.number().int().min(0).max(999).default(0), active: zCheck.default(false) }), fd);
    if (f.bad) return f.bad;
    const { id, ...v } = f.data;
    if (v.pricePaise > 0 && v.pricePaise < 100) return fail("Please check the highlighted fields.", { pricePaise: "Use 0 for free, or at least 1 rupee." });
    if (v.comparePaise !== null && v.comparePaise <= v.pricePaise) return fail("Please check the highlighted fields.", { comparePaise: "The old price must be higher than the price." });
    const values = { ...v, warrantyDays: v.warrantyDays ?? 0 };
    if (id) await db.update(variants).set(values).where(and(eq(variants.id, id), eq(variants.productId, v.productId)));
    else await db.insert(variants).values({ ...values, active: true });
    await audit(me, id ? "plan.update" : "plan.create", `Product ${v.productId}: ${v.name}, ${rupees(v.pricePaise)}`);
    revalidatePath("/", "layout");
    return done(id ? "Saved." : "Plan added.");
  });
}

export async function deleteFile(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const [f] = await db.select().from(productFiles).where(eq(productFiles.id, Number(fd.get("id")))).limit(1);
    if (!f) return fail("File not found.");
    await db.delete(productFiles).where(eq(productFiles.id, f.id));
    await deleteStored("files", f.storedName);
    await audit(me, "file.delete", f.name);
    revalidatePath("/admin/products", "layout");
    return done("File deleted.");
  });
}

export async function addKeys(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const f = parse(z.object({ variantId: zId, keys: z.string().max(500_000) }), fd);
    if (f.bad) return f.bad;
    const [v] = await db.select({ id: variants.id, name: products.name, type: products.type }).from(variants).innerJoin(products, eq(products.id, variants.productId)).where(eq(variants.id, f.data.variantId)).limit(1);
    if (v?.type !== "key") return fail("Choose a plan that sells keys.");
    const list = [...new Set(f.data.keys.split(/\r?\n/).map((s) => s.trim()).filter(Boolean))];
    if (!list.length) return fail("Please check the highlighted fields.", { keys: "Paste at least one key, one on each line." });
    if (list.length > 5000 || list.some((k) => k.length > 1000)) return fail("Add at most 5,000 keys at a time, each up to 1,000 characters.");
    let added = 0;
    for (let i = 0; i < list.length; i += 200) {
      const [r] = await db.insert(licenseKeys).ignore().values(list.slice(i, i + 200).map((k) => ({ variantId: v.id, valueEnc: encrypt(k), valueHash: blindIndex(k) })));
      added += r.affectedRows;
    }
    const sent = await retryAwaitingStock(v.id);
    await audit(me, "stock.add", `${v.name}: ${added} keys`);
    after(() => flushEmails());
    revalidatePath("/", "layout");
    return done(`${added} added${list.length - added ? `, ${list.length - added} skipped because they were already there` : ""}.${sent ? ` ${sent} waiting ${sent === 1 ? "order was" : "orders were"} delivered.` : ""}`);
  });
}

export async function removeUnsoldKeys(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const id = Number(fd.get("variantId"));
    const [r] = await db.delete(licenseKeys).where(and(eq(licenseKeys.variantId, id), eq(licenseKeys.status, "available")));
    await audit(me, "stock.clear", `Plan ${id}: ${r.affectedRows} unsold keys removed`);
    revalidatePath("/", "layout");
    return done(`${r.affectedRows} unsold keys removed.`);
  });
}

export async function saveCategory(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const id = Number(fd.get("id")) || 0;
    if (fd.get("delete")) {
      await db.update(products).set({ categoryId: null }).where(eq(products.categoryId, id));
      await db.delete(categories).where(eq(categories.id, id));
    } else {
      const f = parse(z.object({ name: z.string().trim().min(2, "Enter a name.").max(80), description: zOpt(255), sort: z.coerce.number().int().min(0).max(999).default(0) }), fd);
      if (f.bad) return f.bad;
      try {
        if (id) await db.update(categories).set(f.data).where(eq(categories.id, id));
        else await db.insert(categories).values({ ...f.data, slug: slugify(f.data.name) });
      } catch (e) { if (duplicate(e)) return fail("Please check the highlighted fields.", { name: "That category already exists." }); throw e; }
    }
    await audit(me, "category.save", String(fd.get("name") || id));
    revalidatePath("/", "layout");
    return done();
  });
}

// ---- Customers and subscriptions ----------------------------------------------------------------

export async function updateCustomer(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const [u] = await db.select().from(users).where(eq(users.id, Number(fd.get("id")))).limit(1);
    if (!u || u.status === "deleted") return fail("Customer not found.");
    const what = String(fd.get("do"));
    if (u.id === me.id && what !== "credit") return fail("You cannot change your own access.");
    if (what === "suspend" || what === "restore") {
      await db.update(users).set({ status: what === "suspend" ? "suspended" : "active" }).where(eq(users.id, u.id));
      if (what === "suspend") await signOutEverywhere(u.id);
    } else if (what === "role") {
      const role = z.enum(["customer", "staff", "admin"]).parse(fd.get("role"));
      await db.update(users).set({ role }).where(eq(users.id, u.id));
      await signOutEverywhere(u.id); // the next sign-in gets the shorter staff session
    } else if (what === "reset2fa") {
      await db.update(users).set({ totpEnabledAt: null, totpSecretEnc: null, recoveryCodes: null, totpLastStep: null }).where(eq(users.id, u.id));
      await signOutEverywhere(u.id);
      await queueEmail({ to: u.email, subject: "2-step sign-in was reset", heading: "2-step sign-in was reset", lines: ["Our team turned it off at your request. If you did not ask for this, contact us now."], cta: { label: "Contact support", path: "/support" } });
    } else if (what === "link") {
      if (u.role !== "customer" || u.status !== "active") return fail("Only for customers whose account is open.");
      // Bound to "staff", so using it does not count as proof that the email address works.
      const t = await issueToken(u.id, "reset", 24 * 60, "staff");
      await audit(me, "customer.link", u.email);
      return done("Works once, for 24 hours.", { url: `${APP_URL}/reset-password?token=${t}` });
    } else if (what === "email") {
      const f = parse(z.object({ email: zEmail, name: zName }), fd);
      if (f.bad) return f.bad;
      if (f.data.email !== u.email) {
        if (!(await moveEmail(u, f.data.email, false, "Our team changed it at your request."))) return fail("Please check the highlighted fields.", { email: "Another account uses this email." });
        await signOutEverywhere(u.id);
      }
      await db.update(users).set({ name: f.data.name }).where(eq(users.id, u.id));
    } else if (what === "credit") {
      const f = parse(z.object({ amount: z.string().trim().regex(/^-?\d{1,6}(\.\d{1,2})?$/, "Enter an amount like 100 or -50."), reason: z.string().trim().min(3, "Say why.").max(180) }), fd);
      if (f.bad) return f.bad;
      const amountPaise = Math.round(Number(f.data.amount) * 100);
      if (!amountPaise) return fail("Please check the highlighted fields.", { amount: "Enter an amount other than zero." });
      if (amountPaise < 0 && -amountPaise > (await creditBalance(u.id))) return fail("Please check the highlighted fields.", { amount: "That is more than their balance." });
      await db.insert(creditLedger).values({ userId: u.id, amountPaise, reason: f.data.reason });
    } else return fail("Unknown action.");
    await audit(me, `customer.${what}`, `${u.email} ${what === "role" ? fd.get("role") : what === "credit" ? `${fd.get("amount")}: ${fd.get("reason")}` : ""}`.trim());
    after(() => flushEmails());
    revalidatePath("/admin/customers", "layout");
    return done();
  });
}

export async function changeGrant(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const [g] = await db.select().from(grants).where(eq(grants.id, Number(fd.get("id")))).limit(1);
    if (!g) return fail("Not found.");
    if (fd.get("end")) {
      await db.update(grants).set({ status: "revoked" }).where(eq(grants.id, g.id));
      await audit(me, "subscription.end", `Subscription ${g.id}`);
    } else {
      const days = z.coerce.number().int().min(1).max(3650).safeParse(fd.get("days"));
      if (!days.success || !g.endsAt) return fail("Enter how many days to add.");
      const endsAt = addDays(g.endsAt > new Date() ? g.endsAt : new Date(), days.data);
      await db.update(grants).set({ endsAt, status: "active", reminded: 0 }).where(eq(grants.id, g.id));
      await audit(me, "subscription.extend", `Subscription ${g.id} to ${day(endsAt)}`);
    }
    revalidatePath("/admin/subscriptions");
    return done();
  });
}

// ---- Coupons, reviews, tickets ------------------------------------------------------------------

export async function saveCoupon(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const id = Number(fd.get("id")) || 0;
    if (fd.get("toggle")) {
      await db.update(coupons).set({ active: sql`NOT ${coupons.active}` }).where(eq(coupons.id, id));
      await audit(me, "coupon.toggle", `Coupon ${id}`);
      revalidatePath("/admin/coupons");
      return done();
    }
    const f = parse(z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,32}$/, "Use 3 to 32 letters and numbers."), type: z.enum(["percent", "flat"]), value: zRupees, minPaise: zRupeesOpt, maxDiscountPaise: zRupeesOpt, usageLimit: zIntOpt(1, 1e6), perUser: z.coerce.number().int().min(1).max(1000).default(1), startsAt: zDateOpt, endsAt: zDateOpt }), fd);
    if (f.bad) return f.bad;
    const value = f.data.type === "percent" ? f.data.value / 100 : f.data.value;
    if (f.data.type === "percent" && (value < 1 || value > 100 || !Number.isInteger(value))) return fail("Please check the highlighted fields.", { value: "Enter a whole percentage from 1 to 100." });
    if (f.data.startsAt && f.data.endsAt && f.data.startsAt >= f.data.endsAt) return fail("Please check the highlighted fields.", { endsAt: "The end must be after the start." });
    try { await db.insert(coupons).values({ ...f.data, value, minPaise: f.data.minPaise ?? 0 }); } catch (e) { if (duplicate(e)) return fail("Please check the highlighted fields.", { code: "That code already exists." }); throw e; }
    await audit(me, "coupon.create", f.data.code);
    revalidatePath("/admin/coupons");
    return done("Code created.");
  });
}

export async function moderateReview(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const status = z.enum(["published", "hidden"]).parse(fd.get("status"));
    await db.update(reviews).set({ status }).where(eq(reviews.id, Number(fd.get("id"))));
    await audit(me, `review.${status}`, `Review ${fd.get("id")}`);
    revalidatePath("/", "layout");
    return done();
  });
}

/** Starts a conversation about an order, for example to ask for a code the brand sent to the customer. */
export async function messageBuyer(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const f = parse(z.object({ number: z.string().max(20), body: z.string().trim().min(5, "Write a message.").max(5000) }), fd);
    if (f.bad) return f.bad;
    const [o] = await db.select({ id: orders.id, number: orders.number, userId: orders.userId, email: orders.email, name: orders.billingName }).from(orders).where(eq(orders.number, f.data.number)).limit(1);
    if (!o) return fail("Order not found.");
    const number = `T-${randomCode(6)}`, now = new Date();
    const [t] = await db.insert(tickets).values({ number, userId: o.userId, name: o.name, email: o.email, orderId: o.id, category: "delivery", subject: `About your order ${o.number}`, status: "answered", createdAt: now, updatedAt: now });
    await db.insert(ticketMessages).values({ ticketId: t.insertId, userId: me.id, isStaff: true, body: f.data.body });
    await queueEmail({ to: o.email, subject: `We need something for order ${o.number}`, heading: "We have a question about your order", lines: ["Open the conversation to read it and reply."], cta: { label: "Read and reply", path: `/account/support/${number}` } });
    await audit(me, "ticket.start", `${number} on ${o.number}`);
    after(() => flushEmails());
    revalidatePath(`/admin/orders/${o.number}`);
    return done((await emailWorks()) ? "Sent. The customer has an email, and you will see the reply under Support." : "Sent. The customer sees it on their order page. Email is not connected, so also tell them on WhatsApp.");
  });
}

export async function answerTicket(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff();
    const [t] = await db.select().from(tickets).where(eq(tickets.number, String(fd.get("number")))).limit(1);
    if (!t) return fail("Ticket not found.");
    const body = String(fd.get("body") || "").trim().slice(0, 5000);
    const close = Boolean(fd.get("close"));
    if (!body && !close) return fail("Please check the highlighted fields.", { body: "Write a reply." });
    if (body) {
      await db.insert(ticketMessages).values({ ticketId: t.id, userId: me.id, isStaff: true, body });
      // Guests have no account to read the reply in, so it goes in the email itself.
      await queueEmail({ to: t.email, subject: `Re: ${t.subject} (${t.number})`, heading: "We replied to your message", lines: t.userId ? ["Open the conversation to read our reply."] : body.split(/\n+/), cta: t.userId ? { label: "Read the reply", path: `/account/support/${t.number}` } : undefined });
    }
    await db.update(tickets).set({ status: close ? "closed" : "answered", updatedAt: new Date() }).where(eq(tickets.id, t.id));
    await audit(me, close ? "ticket.close" : "ticket.reply", t.number);
    after(() => flushEmails());
    revalidatePath("/admin/tickets", "layout");
    return done(close ? "Closed." : t.userId || (await emailWorks()) ? "Reply sent." : `Saved here, but not sent, because email is not connected. Write to ${t.email} from your own mailbox.`);
  });
}

// ---- Content and settings -----------------------------------------------------------------------

export async function savePage(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const f = parse(z.object({ slug: z.string().max(60), title: z.string().trim().min(2, "Enter a title.").max(120), body: z.string().trim().min(20, "Write the page.").max(100_000) }), fd);
    if (f.bad) return f.bad;
    await db.update(pages).set({ title: f.data.title, body: f.data.body, updatedAt: new Date() }).where(eq(pages.slug, f.data.slug));
    await audit(me, "page.update", f.data.slug);
    revalidatePath("/legal", "layout");
    return done("Published.");
  });
}

export async function saveFaq(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const id = Number(fd.get("id")) || 0;
    if (fd.get("delete")) await db.delete(faqs).where(eq(faqs.id, id));
    else {
      const f = parse(z.object({ question: z.string().trim().min(5, "Write the question.").max(200), answer: z.string().trim().min(5, "Write the answer.").max(5000), sort: z.coerce.number().int().min(0).max(999).default(0) }), fd);
      if (f.bad) return f.bad;
      if (id) await db.update(faqs).set(f.data).where(eq(faqs.id, id)); else await db.insert(faqs).values(f.data);
    }
    await audit(me, "faq.save", String(fd.get("question") || id).slice(0, 100));
    revalidatePath("/", "layout");
    return done();
  });
}

const optEmail = z.union([z.literal(""), zEmail], "Enter a valid email address.");
const text = (max: number) => z.string().trim().max(max);
const RULES = {
  storeName: text(60).min(2, "Enter a store name."), tagline: text(160), announcement: text(200), heroTitle: text(80).min(3, "Write a short headline."), heroText: text(240), udyam: text(30).toUpperCase().refine((s) => !s || /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/.test(s), "Enter it like UDYAM-MH-12-0123456."), community: text(200).refine((s) => !s || /^https:\/\/[^\s"<>]+$/.test(s), "Paste the full https:// link."), legalName: text(160), address: text(400), jurisdiction: text(120), supportEmail: optEmail, supportPhone: text(30), whatsapp: text(30), supportHours: text(120), grievanceOfficer: text(120), adminAlertEmail: optEmail,
  gstin: text(15).toUpperCase().refine((s) => !s || GSTIN_RE.test(s), "Enter a valid 15-character GSTIN."), gstRate: z.coerce.number().int().min(0).max(40), sellerState: z.enum(["", ...INDIAN_STATES] as [string, ...string[]]), invoicePrefix: text(10).regex(/^[A-Za-z0-9-]{1,10}$/, "Use letters, numbers and dashes."),
  razorpayEnabled: zCheck.default(false),
  referralEnabled: zCheck.default(false), referralDiscountPercent: z.coerce.number().int().min(0).max(90), referralRewardPaise: zRupees, referralMinOrderPaise: zRupees,
  comboPercent: z.coerce.number().int().min(0).max(50), comboMin: z.coerce.number().int().min(2).max(10),
  lowStockThreshold: z.coerce.number().int().min(0).max(1000), refundWindowDays: z.coerce.number().int().min(1).max(60), refundProcessDays: z.coerce.number().int().min(1).max(30), requireAdmin2fa: zCheck.default(false),
} satisfies Record<Exclude<keyof Settings, UpiKey>, z.ZodType>;
/** Where the money goes. Only saveUpi() changes these, because it asks for the password. */
type UpiKey = "upiEnabled" | "upiId" | "upiName";

export async function updateSettings(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    // Each section of the settings page lists the fields it contains, so unticked boxes are saved as off.
    const keys = String(fd.get("$keys")).split(",").filter((k): k is keyof typeof RULES => Object.hasOwn(RULES, k));
    const shape = Object.fromEntries(keys.map((k) => [k, RULES[k]]));
    const f = parse(z.object(shape), fd);
    if (f.bad) return f.bad;
    await saveSettings(f.data as Partial<Settings>);
    await audit(me, "settings.update", keys.join(", "));
    revalidatePath("/", "layout");
    return done();
  });
}

export async function sendTestEmail(_: FormState) {
  return guard(async () => {
    const me = await requireStaff("admin");
    if (!(await smtp()).ready) return fail("Email is not connected yet. Connect it in Settings.");
    const s = await getSettings(), to = s.adminAlertEmail || s.supportEmail || me.email;
    await queueEmail({ to, subject: "Test email", heading: "Email is working", lines: ["Your store can send email."] });
    const r = await flushEmails();
    revalidatePath("/admin/activity");
    return r.failed ? fail("Some emails could not be sent. The list below says why.") : done(`Sent to ${to}.`);
  });
}

export async function retryEmail(_: FormState, fd: FormData) {
  return guard(async () => {
    await requireStaff("admin");
    await db.update(emails).set({ status: "queued", attempts: 0, nextAttemptAt: new Date() }).where(and(eq(emails.id, Number(fd.get("id"))), inArray(emails.status, ["failed", "not_configured"])));
    await flushEmails();
    revalidatePath("/admin/activity");
    return done("Tried again.");
  });
}

export async function runJobsNow(_: FormState) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const r = await runJobs();
    await audit(me, "jobs.run", r.summary);
    revalidatePath("/admin", "layout");
    return r.ok ? done(r.summary) : fail(r.summary);
  });
}
