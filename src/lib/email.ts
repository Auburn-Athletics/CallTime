import "server-only";

/** Whether outgoing email is set up (RESEND_API_KEY and EMAIL_FROM). */
export const emailConfigured = () => !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;

/**
 * Sends a plain-text email through Resend when RESEND_API_KEY and EMAIL_FROM
 * are set. Returns false when email isn't set up or the send fails.
 */
export async function sendEmail(to: string | null, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY;
  const fromAddress = process.env.EMAIL_FROM;
  if (!key || !fromAddress || !to) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress, to, subject, text }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
