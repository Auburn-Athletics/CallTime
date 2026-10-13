import { timingSafeEqual } from "node:crypto";
import { sendShiftReminders } from "@/lib/reminders";

function matches(given: string | null | undefined, secret: string) {
  const a = Buffer.from((given ?? "").trim());
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * For a scheduler such as cron-job.org or Vercel Cron. Send the CRON_SECRET either as
 * "Authorization: Bearer <CRON_SECRET>" or in the address as ?key=<CRON_SECRET>.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = req.headers.get("authorization")?.replace(/^\s*bearer\s+/i, "");
  const key = new URL(req.url).searchParams.get("key");
  if (!secret || !(matches(bearer, secret) || matches(key, secret))) return new Response("Not allowed", { status: 401 });
  return Response.json({ sent: await sendShiftReminders() });
}
