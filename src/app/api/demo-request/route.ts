import { z } from "zod";
import { allowHit, clientIp } from "@/lib/rate-limit";
import { sendEmail } from "@/lib/email";
import { inbox } from "@/lib/inbox";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

// Request a Demo on the CallTime website (/calltime, Jake 2026-10-15) emails
// Jake. Anyone can send it, so it checks the fields, ignores bots that fill
// the hidden "website" box, and takes at most 5 requests an hour per address and
// 30 a day in all (see allow below).
// Sent to FEEDBACK_EMAIL, else ADMIN_EMAIL (src/lib/inbox.ts).
const PER_ADDRESS_PER_HOUR = 5;
const PER_DAY = 30;

/**
 * Whether this request may go out. The counts are kept with the database's atomic rate limits (security review,
 * 2026-11-18): the old list in app_settings was read and written back, so requests at the same moment could slip
 * past it, and it trusted the first X-Forwarded-For address, which anyone can set. clientIp() only trusts the
 * address the platform (or TRUST_PROXY) vouches for. Fails closed: with the database down nothing is sent.
 */
async function allow() {
  const ip = await clientIp();
  if (ip !== "unknown" && !(await allowHit(`demo-request:${ip}`, PER_ADDRESS_PER_HOUR, 60 * 60, { failClosed: true }))) return false;
  return allowHit("demo-request:all", PER_DAY, 24 * 60 * 60, { failClosed: true });
}

const input = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  organization: z.string().trim().min(1).max(200),
  phone: z.string().trim().max(40).optional().default(""),
  message: z.string().trim().max(3000).optional().default(""),
  website: z.string().optional(),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = input.safeParse(body);
  if (!parsed.success) return Response.json({ error: "Fill in your name, a valid email, and your school or company." }, { status: 400 });
  const { name, email, organization, phone, message, website } = parsed.data;
  if (website) return Response.json({ ok: true });

  if (!(await allow())) return Response.json({ error: "We already have your request. We'll be in touch soon." }, { status: 429 });

  const at = nowLocal();
  const text = [
    `Demo request from ${name}`,
    `Sent: ${formatDay(at)}, ${at.slice(0, 4)} at ${formatTime(at)}`,
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    `School or company: ${organization}`,
    `Phone: ${phone || "not given"}`,
    "",
    message ? `Message:\n${message}` : "No message.",
  ].join("\n");
  const to = inbox("FEEDBACK_EMAIL");
  if (!to) return Response.json({ error: "Requests aren't being taken here right now. Please try again later." }, { status: 503 });
  const sent = await sendEmail(to, `CallTime demo request: ${name}, ${organization}`, text, { replyTo: email, evenInDemo: true });
  if (!sent) return Response.json({ error: `It didn't send. Email ${to} instead.` }, { status: 502 });
  return Response.json({ ok: true });
}
