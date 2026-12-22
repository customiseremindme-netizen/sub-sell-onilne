import "dotenv/config";
import { readFileSync } from "node:fs";
import { categories, db, faqs, licenseKeys, pages, pool, productFiles, products, variants, type ProductType } from "../src/db";
import { blindIndex, encrypt, randomCode } from "../src/lib/crypto";
import { slugify } from "../src/lib/format";
import { saveFile } from "../src/lib/storage";

// Adds policies and answers when missing, and never overwrites what you edited in the admin.
//   npm run db:seed            policies and answers only
//   npm run db:seed -- --demo  also sample products, on an empty shop

const PAGES = [["terms", "Terms and conditions"], ["privacy", "Privacy policy"], ["refunds", "Refund policy"], ["delivery", "Delivery policy"], ["copyright", "Copyright complaints"], ["about", "About us"]] as const;

const FAQS: [string, string][] = [
  ["How fast do I get my order?", "Downloads, keys and memberships appear in your account as soon as your payment is confirmed, usually in under a minute. Activations by our team are normally done within 24 hours."],
  ["Where do I find what I bought?", "Sign in and open [your library](/account/library). Everything you own is there, including past keys and downloads."],
  ["Will I be charged again automatically?", "No. We do not store your card and nothing renews by itself. We send a reminder a week before a plan ends and again the day before."],
  ["What if I renew early?", "You lose nothing. The new period starts on the day your current one ends."],
  ["How can I pay?", "By UPI, debit or credit card, net banking or wallet. The options available today are shown at checkout."],
  ["Something is not working. What do I do?", "Open the order in your account and choose **Report a problem**. If the product has a warranty we replace it, and if we cannot, we refund you."],
  ["Can I get a refund?", "Yes, if we could not deliver, the product does not work or it is not as described. Ask within {{refund_days}} working days. The [refund policy](/legal/refunds) has the details."],
  ["Do I get a GST invoice?", "Every paid order has an invoice you can print or save. Businesses can add their GSTIN at checkout."],
  ["Is it safe to pay here?", "Payments are handled by a licensed payment provider. We never see your full card number, CVV or UPI PIN, and we will never ask for them."],
];

type Plan = [name: string, rupees: number, compare: number | null, days: number | null, warranty?: number, max?: number];
type Sample = { name: string; tagline: string; type: ProductType; cat: string; accent: string; body: string; plans: Plan[]; featured?: boolean; member?: boolean; prompt?: string; keys?: number };
const SAMPLES: Sample[] = [
  { name: "All-access membership", type: "membership", cat: "memberships", accent: "plum", featured: true, tagline: "Every template and toolkit in the shop, open for as long as you are a member.", plans: [["1 month", 449, null, 30], ["3 months", 1149, 1347, 90], ["1 year", 3799, 5388, 365]], body: "- Download any included product, as often as you like\n- New products are added to your library when we publish them\n- Files you downloaded stay yours after the membership ends\n- Ends by itself, with a reminder first" },
  { name: "StreamBox Premium", type: "manual", cat: "subscriptions", accent: "coral", featured: true, tagline: "Films and series on your own StreamBox account. Sample product.", plans: [["1 month", 149, 199, 30, 30, 1], ["3 months", 419, 597, 90, 90, 1], ["1 year", 1499, 2388, 365, 365, 1]], prompt: "Email of your StreamBox account", body: "## How it works\n\n1. Tell us the email of your own StreamBox account at checkout.\n2. We apply the plan to it, usually within a few hours.\n3. Your order shows the details and the end date.\n\nWe never ask for your password, and you do not share the account with anyone." },
  { name: "TuneWave Music", type: "key", cat: "subscriptions", accent: "leaf", featured: true, tagline: "A code that adds ad-free music to your own account. Sample product.", plans: [["3 months", 249, 357, 90, 30, 2], ["1 year", 899, 1428, 365, 30, 2]], keys: 6, body: "## How it works\n\nYour code appears in the order as soon as you pay. Redeem it in the TuneWave app under **Account, Redeem**." },
  { name: "GameCoin gift card", type: "key", cat: "gift-cards", accent: "gold", featured: true, tagline: "A code to top up a GameCoin wallet. Sample product.", plans: [["₹500 card", 485, 500, null, 0, 5], ["₹1,000 card", 965, 1000, null, 0, 5]], keys: 6, body: "## How it works\n\nThe code appears in your order as soon as you pay, and has no end date in our shop. Check the expiry printed with the code. Gift cards cannot be returned once the code has been shown." },
  { name: "Festive poster pack", type: "file", cat: "templates", accent: "gold", featured: true, member: true, tagline: "60 editable posters for Diwali, Pongal, Eid, Onam and Christmas.", plans: [["Full pack", 349, 599, null]], body: "## What is inside\n\n- 60 posters in square, story and A4 sizes\n- Editable text, colours and logo area\n- Free fonts only, with links\n\n## What you need\n\nAny editor that opens PSD or SVG files." },
  { name: "GST invoice and quotation kit", type: "file", cat: "business", accent: "teal", featured: true, member: true, tagline: "Spreadsheets that number, total and split GST for you.", plans: [["Full kit", 249, null, null]], body: "## What is inside\n\n- Invoice, quotation, proforma and credit note sheets\n- CGST, SGST and IGST worked out from the state you pick\n- A yearly summary for your accountant\n\n## What you need\n\nExcel 2016 or newer, or Google Sheets." },
  { name: "Reels hook library", type: "file", cat: "templates", accent: "coral", member: true, tagline: "400 tested opening lines, sorted by niche and goal.", plans: [["Full library", 199, 299, null]], body: "## What is inside\n\n- 400 hooks in English, sorted by niche\n- 40 fill-in script outlines\n- A 30-day posting planner" },
  { name: "Résumé and cover letter set", type: "file", cat: "templates", accent: "sky", member: true, tagline: "12 clean layouts that job portals can read.", plans: [["Full set", 179, null, null]], body: "## What is inside\n\n- 12 résumé layouts with matching cover letters\n- Notes on what to write in each section\n- Word and Google Docs versions" },
  { name: "PixelDesk photo editor", type: "key", cat: "software", accent: "leaf", featured: true, tagline: "Licence key for one Windows or Mac computer. Sample product.", plans: [["1 year, 1 device", 899, 1499, 365, 365, 3], ["Lifetime, 1 device", 2499, 3999, null, 180, 3]], keys: 8, body: "## How it works\n\n1. Buy, then open your order to see the key.\n2. Install PixelDesk from its official site.\n3. Paste the key under **Help, Activate**." },
  { name: "SafeNet antivirus", type: "key", cat: "software", accent: "sky", tagline: "Protection for up to 3 devices. Sample product.", plans: [["1 year, 3 devices", 649, 999, 365, 365, 2]], keys: 4, body: "## How it works\n\nYour key appears in the order as soon as you pay. Enter it in the app to start your year of protection." },
  { name: "Business email setup", type: "manual", cat: "business", accent: "plum", tagline: "We set up name@yourbusiness on your own domain.", plans: [["1 mailbox, 1 year", 1299, null, 365, 30, 5]], prompt: "Your domain name, e.g. mybusiness.in", body: "## What we do\n\n- Create the mailbox on your domain\n- Add the records that keep your email out of spam\n- Send you the sign-in details in your account\n\nWe never ask for your domain password. We send you the records to add, or you can invite us as a user." },
  { name: "Website care plan", type: "manual", cat: "business", accent: "teal", featured: true, tagline: "Monthly updates, backups and small fixes for your website.", plans: [["1 month", 999, null, 30, 0, 1], ["6 months", 5499, 5994, 180, 0, 1]], prompt: "Your website address", body: "## Every month\n\n- Software and security updates\n- A tested backup\n- Up to 2 hours of small changes" },
];
const CATS = [["subscriptions", "Subscriptions", "Apps, streaming and music plans on your own account"], ["gift-cards", "Gift cards", "Codes to top up, use or send"], ["templates", "Templates", "Designs, posts and documents you can edit"], ["software", "Software keys", "Licences delivered the moment you pay"], ["business", "For your business", "Tools and services that save office hours"], ["memberships", "Memberships", "One payment, everything included"]] as const;

async function main() {
  for (const [slug, title] of PAGES) await db.insert(pages).ignore().values({ slug, title, body: readFileSync(`content/legal/${slug}.md`, "utf8").trim() });
  if (!(await db.select().from(faqs).limit(1)).length) await db.insert(faqs).values(FAQS.map(([question, answer], sort) => ({ question, answer, sort })));
  console.log("Policies and answers are in place.");

  if (!process.argv.includes("--demo")) return;
  if ((await db.select({ id: products.id }).from(products).limit(1)).length) return console.log("The shop already has products, so samples were not added.");
  for (const [i, [slug, name, description]] of CATS.entries()) await db.insert(categories).ignore().values({ slug, name, description, sort: i });
  const cats = await db.select().from(categories);
  for (const [n, s] of SAMPLES.entries()) {
    const [{ insertId: productId }] = await db.insert(products).values({ slug: slugify(s.name), name: s.name, tagline: s.tagline, description: s.body, type: s.type, categoryId: cats.find((c) => c.slug === s.cat)?.id, accent: s.accent, status: "active", featured: s.featured, inMembership: s.member, activationPrompt: s.prompt, createdAt: new Date(Date.now() - n * 60_000) });
    for (const [sort, [name, price, compare, durationDays, warrantyDays = 0, maxPerOrder = 1]] of s.plans.entries()) {
      const [{ insertId: variantId }] = await db.insert(variants).values({ productId, name, pricePaise: price * 100, comparePaise: compare ? compare * 100 : null, durationDays, warrantyDays, maxPerOrder, sort });
      const keys = Array.from({ length: s.keys ?? 0 }, () => `SAMPLE-${randomCode(5)}-${randomCode(5)}-${randomCode(5)}`);
      if (keys.length) await db.insert(licenseKeys).values(keys.map((k) => ({ variantId, valueEnc: encrypt(k), valueHash: blindIndex(k) })));
    }
    if (s.type === "file") {
      const f = await saveFile(new Blob([`${s.name}\n\nThis is a sample file. Replace it with your real product in the admin.\n`]).stream() as ReadableStream<Uint8Array>);
      await db.insert(productFiles).values({ productId, name: `${slugify(s.name)}.txt`, storedName: f.name, size: f.size });
    }
  }
  console.log(`${SAMPLES.length} sample products added.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
