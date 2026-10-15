import "server-only";
import { isDemo } from "@/lib/demo-mode";

// Outgoing email, by SMTP (e.g. a department Gmail account with an app
// password: SMTP_HOST=smtp.gmail.com, SMTP_USER, SMTP_PASS) or by Resend
// (RESEND_API_KEY and EMAIL_FROM). SMTP wins when both are set.

const smtpConfigured = () => !!process.env.SMTP_HOST && !!process.env.SMTP_USER && !!process.env.SMTP_PASS;
const resendConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

/** Whether outgoing email is set up. */
export const emailConfigured = () => smtpConfigured() || resendConfigured();

let transport: import("nodemailer").Transporter | undefined;

async function sendSmtp(to: string, subject: string, text: string, replyTo?: string) {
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
  const from = process.env.EMAIL_FROM ?? `Crew Scheduler <${process.env.SMTP_USER}>`;
  await transport.sendMail({ from, to, subject, text, ...(replyTo ? { replyTo } : {}) });
  return true;
}

async function sendResend(to: string, subject: string, text: string, replyTo?: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  return res.ok;
}

/** Sends a plain-text email. Returns false when email isn't set up or the send fails. `replyTo` sets who a reply goes to. */
export async function sendEmail(to: string | null, subject: string, text: string, opts: { replyTo?: string; evenInDemo?: boolean } = {}) {
  if (!to) return false;
  // The demo site emails no one, except feedback and feature requests to Jake when it has email set up.
  if (isDemo() && !opts.evenInDemo) return false;
  try {
    if (smtpConfigured()) return await sendSmtp(to, subject, text, opts.replyTo);
    if (resendConfigured()) return await sendResend(to, subject, text, opts.replyTo);
    return false;
  } catch (e) {
    console.error("Email failed:", e);
    return false;
  }
}
