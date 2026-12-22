import { and, eq, lte, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, emails, type DB } from "@/db";
import { APP_URL, SMTP } from "./env";
import { getSettings } from "./settings";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export type Mail = {
  to: string; subject: string; heading: string; lines: string[];
  rows?: [string, string][]; cta?: { label: string; path: string };
};

/** Writes to the outbox. Pass a transaction so the email exists only if the change it reports does. */
export async function queueEmail(m: Mail, tx: DB = db) {
  if (!m.to) return;
  const s = await getSettings();
  const url = m.cta ? APP_URL + m.cta.path : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f3f0f8;font-family:Arial,Helvetica,sans-serif;color:#24143a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:16px" cellpadding="0" cellspacing="0">
<tr><td style="padding:24px 32px 0;font-size:18px;font-weight:bold;color:#4b1d7a">${esc(s.storeName)}</td></tr>
<tr><td style="padding:16px 32px 32px"><h1 style="font-size:24px;line-height:1.25;margin:0 0 12px">${esc(m.heading)}</h1>
${m.lines.map((l) => `<p style="font-size:16px;line-height:1.55;margin:0 0 12px">${esc(l)}</p>`).join("")}
${m.rows?.length ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin:12px 0;border-top:1px solid #e4dcef">${m.rows.map(([a, b]) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e4dcef;font-size:15px">${esc(a)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid #e4dcef;font-size:15px;font-weight:bold">${esc(b)}</td></tr>`).join("")}</table>` : ""}
${m.cta ? `<p style="margin:24px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#ffb71b;color:#24143a;font-weight:bold;font-size:16px;text-decoration:none;padding:14px 24px;border-radius:10px">${esc(m.cta.label)}</a></p>` : ""}
</td></tr></table>
<p style="font-size:13px;color:#6b5a80;max-width:560px">${esc(s.legalName || s.storeName)}${s.address ? " · " + esc(s.address) : ""}${s.supportEmail ? " · " + esc(s.supportEmail) : ""}</p>
</td></tr></table></body></html>`;
  const text = [m.heading, "", ...m.lines, ...(m.rows || []).map(([a, b]) => `${a}: ${b}`), ...(m.cta ? ["", `${m.cta.label}: ${url}`] : []), "", s.storeName].join("\n");
  await tx.insert(emails).values({ to: m.to, subject: m.subject.slice(0, 200), html, text, nextAttemptAt: new Date() });
}

export async function alertAdmin(subject: string, lines: string[], path: string, tx: DB = db) {
  const s = await getSettings();
  await queueEmail({ to: s.adminAlertEmail || s.supportEmail, subject: `[${s.storeName}] ${subject}`, heading: subject, lines, cta: { label: "Open admin", path } }, tx);
}

const RETRY_MIN = [1, 5, 30, 120, 720];

export async function flushEmails(limit = 25) {
  const due = await db.select().from(emails).where(and(eq(emails.status, "queued"), lte(emails.nextAttemptAt, new Date()))).limit(limit);
  if (!due.length) return { sent: 0, failed: 0 };
  if (!SMTP.host) {
    for (const e of due) await db.update(emails).set({ status: "not_configured" }).where(eq(emails.id, e.id));
    return { sent: 0, failed: 0 };
  }
  const transport = nodemailer.createTransport({
    host: SMTP.host, port: SMTP.port, secure: SMTP.port === 465, requireTLS: SMTP.port !== 465, auth: SMTP.user ? { user: SMTP.user, pass: SMTP.pass } : undefined,
  });
  let sent = 0, failed = 0;
  for (const e of due) {
    // Claim the row first so two workers never send the same message.
    const wait = RETRY_MIN[e.attempts] ?? 720;
    const [claim] = (await db.execute(sql`UPDATE emails SET attempts = attempts + 1, next_attempt_at = UTC_TIMESTAMP() + INTERVAL ${wait} MINUTE
      WHERE id = ${e.id} AND status = 'queued' AND attempts = ${e.attempts}`)) as unknown as [{ affectedRows: number }];
    if (!claim.affectedRows) continue;
    try {
      await transport.sendMail({ from: SMTP.from || SMTP.user, to: e.to, subject: e.subject, html: e.html, text: e.text });
      await db.update(emails).set({ status: "sent", sentAt: new Date(), lastError: null }).where(eq(emails.id, e.id));
      sent++;
    } catch (err) {
      const last = e.attempts + 1 >= RETRY_MIN.length;
      await db.update(emails).set({ status: last ? "failed" : "queued", lastError: String((err as Error).message).slice(0, 300) }).where(eq(emails.id, e.id));
      failed++;
    }
  }
  return { sent, failed };
}
