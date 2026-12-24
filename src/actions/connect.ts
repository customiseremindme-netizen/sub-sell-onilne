"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { audit, requireStaff } from "@/lib/auth";
import { confirmPassword } from "@/lib/confirm";
import { razorpay, smtp, writeSecret, type RazorpayKeys, type Smtp } from "@/lib/connect";
import { newToken } from "@/lib/crypto";
import { done, fail, guard, parse, zCheck, zEmail, type FormState } from "@/lib/form";
import { deviceName } from "@/lib/format";
import { alertAdmin, flushEmails, tryMail } from "@/lib/mail";
import { MAIL_HOSTS, MAIL_PORTS, type MailHost } from "@/lib/mailhosts";
import { changeDevices, deviceId, devices, pushService, sendTo } from "@/lib/push";
import { checkRzpKeys } from "@/lib/razorpay";
import { getSettings, saveSettings } from "@/lib/settings";

/*
 * Payments, email and phone alerts, connected by the owner. Whoever controls these gets the shop's money or its password
 * reset links, so every change asks for the password, is logged, and is reported through the route that worked before it.
 */
const HIGHLIGHTED = "Please check the highlighted fields.";

async function report(me: { id: number; email: string }, action: string, what: string, detail: string) {
  await audit(me, action, detail);
  await alertAdmin(what, ["If this was not you or your team, change your password now and check Settings."], "/admin/settings", undefined, { adminOnly: true });
  await flushEmails();
}

export async function connectRazorpay(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const f = parse(z.object({
      keyId: z.string().trim().regex(/^rzp_(live|test)_[A-Za-z0-9]{6,40}$/, "It starts with rzp_live_ or rzp_test_."),
      keySecret: z.string().trim().regex(/^[\w-]{10,80}$/, "Paste the Key Secret that belongs to this Key ID."),
    }), fd);
    if (f.bad) return f.bad;
    const bad = await confirmPassword(me, fd);
    if (bad) return bad;
    const problem = await checkRzpKeys(f.data);
    if (problem) return fail(problem);
    const old = await razorpay(), same = old.keyId === f.data.keyId && Boolean(old.webhookSecret);
    // Test keys, live keys and other accounts each have their own webhooks, so new keys need a new webhook too.
    const webhookSecret = same ? old.webhookSecret : newToken();
    await report(me, "connect.razorpay", "Your Razorpay keys were changed", f.data.keyId);
    await writeSecret("razorpay", { ...f.data, webhookSecret, at: new Date().toISOString() } satisfies RazorpayKeys);
    await saveSettings({ razorpayEnabled: true });
    revalidatePath("/", "layout");
    return done("Razorpay is connected.", same ? undefined : { webhookSecret });
  });
}

export async function newWebhookSecret(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin"), { keyId, keySecret, saved } = await razorpay();
    if (!saved) return fail("Connect Razorpay first.");
    const bad = await confirmPassword(me, fd);
    if (bad) return bad;
    const webhookSecret = newToken();
    await report(me, "connect.webhook", "Your Razorpay webhook secret was changed", keyId);
    await writeSecret("razorpay", { keyId, keySecret, webhookSecret, at: new Date().toISOString() } satisfies RazorpayKeys);
    revalidatePath("/admin/settings");
    return done("", { webhookSecret });
  });
}

export async function connectEmail(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin");
    const other = fd.get("provider") === "other";
    const f = parse(z.object({
      provider: z.enum(Object.keys(MAIL_HOSTS) as [MailHost, ...MailHost[]], "Choose your email provider."),
      user: other ? z.string().trim().min(1, "Enter the sign-in name.").max(190) : zEmail, pass: z.string().min(1, "Enter the password.").max(300),
      // A public name only, so this form cannot be used to reach machines inside the server's own network.
      host: other ? z.string().trim().toLowerCase().max(190).regex(/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, "Enter a server name like smtp.example.com.") : z.string().optional(),
      port: z.coerce.number().refine((p) => MAIL_PORTS.some((x) => x === p), "Choose a port.").default(465),
      from: other ? zEmail : z.string().optional(),
    }), fd);
    if (f.bad) return f.bad;
    const bad = await confirmPassword(me, fd);
    if (bad) return bad;
    const p = MAIL_HOSTS[f.data.provider], from = f.data.from || f.data.user;
    // Google shows app passwords in groups of four, with spaces that are not part of them.
    const pass = f.data.provider === "gmail" ? f.data.pass.replace(/\s/g, "") : f.data.pass;
    let found: Smtp | null = null, problem: Awaited<ReturnType<typeof tryMail>> = null;
    for (const host of other ? [f.data.host!] : p.hosts) {
      const m = { host, port: other ? f.data.port : p.port, user: f.data.user, pass, from };
      const wrong = await tryMail(m, from);
      if (!wrong) { found = m; break; }
      if (!problem || wrong.field === "pass") problem = wrong; // "wrong password" says more than "no answer"
    }
    if (!found) return fail(problem!.text + (problem!.field === "pass" && f.data.provider !== "other" ? ` ${p.hint}` : ""), { [other || problem!.field === "pass" ? problem!.field : "user"]: "Please check this." });
    await report(me, "connect.email", "Your shop's email account was changed", `${from} through ${found.host}`);
    await writeSecret("smtp", found);
    const s = await getSettings(), alerts = s.adminAlertEmail || s.supportEmail;
    if (!alerts) await saveSettings({ adminAlertEmail: from });
    revalidatePath("/", "layout");
    return done(`We sent a test email from ${from} to itself, so please check that it arrived. ${alerts ? `Order alerts go to ${alerts}.` : "Order alerts will go there too. You can change that under Business and contact details."}`);
  });
}

export async function disconnect(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin"), what = fd.get("what") === "smtp" ? "smtp" : "razorpay";
    const bad = await confirmPassword(me, fd);
    if (bad) return bad;
    await report(me, `disconnect.${what}`, what === "smtp" ? "Your shop's email account was disconnected" : "Razorpay was disconnected", "");
    await writeSecret(what, null);
    revalidatePath("/", "layout");
    const still = what === "smtp" ? (await smtp()).ready : (await razorpay()).ready;
    return done(still ? "Removed here. The settings on your server are used again." : "Disconnected.");
  });
}

export async function saveUpi(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff("admin"), s = await getSettings();
    const f = parse(z.object({ upiEnabled: zCheck.default(false), upiId: z.string().trim().max(80).refine((x) => !x || /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(x), "Enter a UPI ID like name@bank."), upiName: z.string().trim().max(80), current: z.string().optional() }), fd);
    if (f.bad) return f.bad;
    const { current: _password, ...upi } = f.data;
    if (upi.upiEnabled && !upi.upiId) return fail(HIGHLIGHTED, { upiId: "Add your UPI ID to turn this on." });
    if (upi.upiId !== s.upiId) {
      if (!fd.get("current")) return fail(HIGHLIGHTED, { current: "Enter your password, because this changes where your money goes." });
      const bad = await confirmPassword(me, fd);
      if (bad) return bad;
      await report(me, "connect.upi", "The UPI ID your customers pay to was changed", `${s.upiId || "none"} to ${upi.upiId || "none"}`);
    } else await audit(me, "settings.update", `UPI ${upi.upiEnabled ? "on" : "off"}`);
    await saveSettings(upi);
    revalidatePath("/", "layout");
    return done(upi.upiEnabled ? "Saved. Customers can pay by UPI. Scan the code below to check it opens your account." : "Saved. UPI is off.");
  });
}

// ---- Alerts on this phone or computer --------------------------------------------------------------

export async function addDevice(x: { endpoint: string; p256dh: string; auth: string }): Promise<FormState> {
  return guard(async () => {
    const me = await requireStaff();
    const key = (n: number) => z.string().regex(/^[\w-]+=*$/).refine((s) => Buffer.from(s, "base64url").length === n);
    const f = z.object({ endpoint: z.string().refine(pushService), p256dh: key(65), auth: key(16) }).safeParse(x);
    if (!f.success) return fail("This browser gave an address we cannot send to. Try Chrome, Edge, Firefox or Safari.");
    const d = { ...f.data, id: deviceId(f.data.endpoint), userId: me.id, name: deviceName((await headers()).get("user-agent")), at: new Date().toISOString() };
    const status = await sendTo(d, { title: "Alerts are on", body: "New orders, payments to check and messages will appear here.", url: "/admin" }).catch(() => 0);
    if (status < 200 || status > 299) return fail("The alert service of your browser did not accept our message. Please try again in a minute.");
    await changeDevices((list) => [...list.filter((o) => o.id !== d.id), d]);
    await audit(me, "alerts.on", d.name);
    revalidatePath("/admin");
    return done("Alerts are on. You should see one now.");
  });
}

export async function removeDevice(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff(), id = String(fd.get("id"));
    await changeDevices((list) => list.filter((d) => d.id !== id || (d.userId !== me.id && me.role !== "admin")));
    await audit(me, "alerts.off");
    revalidatePath("/admin");
    return done("Alerts are off for that device.");
  });
}

export async function testAlert(_: FormState, fd: FormData) {
  return guard(async () => {
    const me = await requireStaff(), d = (await devices()).find((x) => x.id === fd.get("id") && x.userId === me.id);
    if (!d) return fail("Alerts are off for this device. Turn them on again.");
    const status = await sendTo(d, { title: "Test alert", body: "This is how a new order will reach you.", url: "/admin" }).catch(() => 0);
    after(() => flushEmails());
    return status >= 200 && status < 300 ? done("Sent. It should arrive within a few seconds.") : fail(status === 404 || status === 410 ? "This browser has stopped its alerts. Turn them off here and on again." : "The alert service did not answer. Please try again in a minute.");
  });
}
