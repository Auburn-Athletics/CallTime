import { z } from "zod";
import { sendEmail } from "@/lib/email";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

// Request a Demo on the CallTime website (/calltime, Jake 2026-10-15) emails
// Jake. Anyone can send it, so it checks the fields, ignores bots that fill
// the hidden "website" box, and takes at most 5 requests an hour per address.
const TO = process.env.FEEDBACK_EMAIL || "jrm0052@auburn.edu";
const HOUR = 60 * 60 * 1000;
const recent = new Map<string, number[]>();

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

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < HOUR);
  if (times.length >= 5) return Response.json({ error: "We already have your request. We'll be in touch soon." }, { status: 429 });
  recent.set(ip, [...times, now]);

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
  const sent = await sendEmail(TO, `CallTime demo request: ${name}, ${organization}`, text, { replyTo: email, evenInDemo: true });
  if (!sent) return Response.json({ error: `It didn't send. Email ${TO} instead.` }, { status: 502 });
  return Response.json({ ok: true });
}
