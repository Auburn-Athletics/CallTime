import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { inbox } from "@/lib/inbox";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

// Request a Demo on the CallTime website (/calltime, Jake 2026-10-15) emails
// Jake. Anyone can send it, so it checks the fields, ignores bots that fill
// the hidden "website" box, and takes at most 5 requests an hour per address and
// 30 a day in all. The counts are kept in the database (2026-10-22): Vercel restarts
// servers often, and a count kept in memory started over each time.
// Sent to FEEDBACK_EMAIL, else ADMIN_EMAIL (src/lib/inbox.ts).
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PER_ADDRESS_PER_HOUR = 5;
const PER_DAY = 30;
const LOG_KEY = "demoRequestLog";

/** Records this request, unless it's over a limit. Returns whether it may go out. */
async function allow(ip: string, now: number) {
  const db = await getDb();
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, LOG_KEY));
  let log: { ip: string; t: number }[] = [];
  try {
    log = (JSON.parse(row?.value ?? "[]") as typeof log).filter((r) => now - r.t < DAY);
  } catch {}
  if (log.length >= PER_DAY || log.filter((r) => r.ip === ip && now - r.t < HOUR).length >= PER_ADDRESS_PER_HOUR) return false;
  const value = JSON.stringify([...log, { ip, t: now }]);
  await db.insert(appSettings).values({ key: LOG_KEY, value }).onConflictDoUpdate({ target: appSettings.key, set: { value } });
  return true;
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

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await allow(ip, Date.now()))) return Response.json({ error: "We already have your request. We'll be in touch soon." }, { status: 429 });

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
