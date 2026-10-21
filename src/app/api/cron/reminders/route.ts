import { timingSafeEqual } from "node:crypto";
import { sendCertReminders } from "@/lib/certifications";
import { sendChangesEmail } from "@/lib/changes-email";
import { sendPollResults } from "@/lib/polls";
import { sendShiftReminders } from "@/lib/reminders";
import { markReminderRun } from "@/lib/status";
import { sendWeekAhead } from "@/lib/week-ahead";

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
  // Plain-English reasons so whoever sets up the scheduler can tell what to fix; never echoes the secret.
  if (!secret) return new Response("CRON_SECRET is not set on the server. Add it in Vercel and redeploy.", { status: 401 });
  if (!bearer && !key) return new Response("No key sent. Add ?key=<CRON_SECRET> to the address.", { status: 401 });
  if (!(matches(bearer, secret) || matches(key, secret)))
    return new Response("Key does not match CRON_SECRET.", {
      status: 401,
    });
  await markReminderRun();
  // Closed polls ride along: their results are emailed to the administrators once.
  return Response.json({
    sent: await sendShiftReminders(),
    pollResults: await sendPollResults(),
    weekAhead: await sendWeekAhead(),
    certifications: await sendCertReminders(),
    changesEmail: await sendChangesEmail(),
  });
}
