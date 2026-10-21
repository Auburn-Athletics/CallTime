import "server-only";
import { isDemo } from "@/lib/demo-mode";
import { emailSender } from "@/lib/settings";

// Outgoing email, by SMTP (e.g. a department Gmail account with an app
// password: SMTP_HOST=smtp.gmail.com, SMTP_USER, SMTP_PASS) or by Resend
// (RESEND_API_KEY and EMAIL_FROM). SMTP wins when both are set.

const smtpConfigured = () => !!process.env.SMTP_HOST && !!process.env.SMTP_USER && !!process.env.SMTP_PASS;
const resendConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

/** Whether outgoing email is set up. */
export const emailConfigured = () => smtpConfigured() || resendConfigured();

let transport: import("nodemailer").Transporter | undefined;

/** "Name <address>" from EMAIL_FROM or the SMTP account, with the department's own name when it set one. */
function fromLine(name: string | null, fallbackAddress?: string) {
  const env = process.env.EMAIL_FROM ?? "";
  const address = /<([^>]+)>/.exec(env)?.[1] ?? (env.includes("@") ? env.trim() : fallbackAddress);
  const envName = /^\s*"?([^"<]+?)"?\s*</.exec(env)?.[1];
  const shown = (name ?? envName ?? "CallTime").replace(/["<>\r\n]/g, "");
  return `"${shown}" <${address}>`;
}

async function sendSmtp(to: string, subject: string, text: string, replyTo?: string, html?: string, fromName: string | null = null) {
  if (!transport) {
    const nodemailer = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT ?? 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  const from = fromName || !process.env.EMAIL_FROM ? fromLine(fromName, process.env.SMTP_USER) : process.env.EMAIL_FROM;
  await transport.sendMail({ from, to, subject, text, ...(html ? { html } : {}), ...(replyTo ? { replyTo } : {}) });
  return true;
}

async function sendResend(to: string, subject: string, text: string, replyTo?: string, html?: string, fromName: string | null = null) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: fromName ? fromLine(fromName) : process.env.EMAIL_FROM,
      to,
      subject,
      text,
      ...(html ? { html } : {}),
      ...(replyTo ? { reply_to: replyTo.split(",").map((a) => a.trim()) } : {}),
    }),
  });
  return res.ok;
}

/** Sends an email (plain text, plus `html` when given). Returns false when email isn't set up or the send fails. `replyTo` sets who a reply goes to (one address, or several split by commas). */
export async function sendEmail(
  to: string | null,
  subject: string,
  text: string,
  opts: { replyTo?: string; evenInDemo?: boolean; html?: string } = {},
) {
  if (!to) return false;
  // The demo site emails no one, except feedback and feature requests to Jake when it has email set up.
  if (isDemo() && !opts.evenInDemo) return false;
  try {
    if (!emailConfigured()) return false;
    // The department's sender name and reply-to address, when it set them; a reply-to given for this email wins.
    const { fromName, replyTo } = await emailSender().catch(() => ({ fromName: null, replyTo: null }));
    const reply = opts.replyTo ?? replyTo ?? undefined;
    if (smtpConfigured()) return await sendSmtp(to, subject, text, reply, opts.html, fromName);
    return await sendResend(to, subject, text, reply, opts.html, fromName);
  } catch (e) {
    console.error("Email failed:", e);
    return false;
  }
}
