import { timingSafeEqual } from "node:crypto";
import { sendAvailabilityReminders } from "@/lib/availability-reminders";
import { sendCertReminders } from "@/lib/certifications";
import { checkAchievements } from "@/lib/achievements";
import { sendBirthdayGreetings } from "@/lib/birthday-wishes";
import { sendChangesEmail } from "@/lib/changes-email";
import { sendPollResults } from "@/lib/polls";
import { rotateExpiredScheduleLinks } from "@/lib/schedule-link";
import { purgeOldAudit } from "@/lib/audit";
import { purgeOldChecklistProgress } from "@/lib/checklists";
import { sendShiftReminders } from "@/lib/reminders";
import { markReminderRun } from "@/lib/status";
import { sendWeekAhead } from "@/lib/week-ahead";
import { sendCoverageOutlook } from "@/lib/coverage-outlook";

function matches(given: string | null | undefined, secret: string) {
  const a = Buffer.from((given ?? "").trim());
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * For a scheduler such as cron-job.org or Vercel Cron. Send the CRON_SECRET as
 * "Authorization: Bearer <CRON_SECRET>". A secret in the address (?key=) is no longer
 * accepted (security review, 2026-11-18): addresses end up in logs and browser history.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const bearer = req.headers.get("authorization")?.replace(/^\s*bearer\s+/i, "");
  // Plain-English reasons so whoever sets up the scheduler can tell what to fix; never echoes the secret.
  if (!secret) return new Response("CRON_SECRET is not set on the server. Add it in Vercel and redeploy.", { status: 401 });
  if (!bearer)
    return new Response("No key sent. Send the header Authorization: Bearer <CRON_SECRET> (a ?key= in the address no longer works).", {
      status: 401,
    });
  if (!matches(bearer, secret))
    return new Response("Key does not match CRON_SECRET.", {
      status: 401,
    });
  await markReminderRun().catch((e) => console.error("Status mark failed:", e));
  // Each job runs on its own, so one that fails (say, a bad email address) can't stop the others (2026-10-22).
  // Closed polls ride along: their results are emailed to the administrators once.
  const jobs = {
    sent: sendShiftReminders,
    pollResults: sendPollResults,
    weekAhead: sendWeekAhead,
    coverageOutlook: () => sendCoverageOutlook(),
    certifications: sendCertReminders,
    achievements: () => checkAchievements(),
    birthdays: () => sendBirthdayGreetings(),
    availability: () => sendAvailabilityReminders(),
    changesEmail: sendChangesEmail,
    // My schedule links older than a year get a new token (security review, 2026-11-18).
    scheduleLinks: rotateExpiredScheduleLinks,
    // Activity entries older than the administrator's keep-for setting (Dec 4 2026).
    activityLog: purgeOldAudit,
    // Checklist ticks older than the keep-for setting, 90 days unless changed (Position Checklists, Dec 8 2026).
    checklistProgress: purgeOldChecklistProgress,
  };
  const results: Record<string, number | string> = {};
  let failed = false;
  for (const [name, job] of Object.entries(jobs)) {
    try {
      results[name] = await job();
    } catch (e) {
      failed = true;
      console.error(`Cron job ${name} failed:`, e);
      results[name] = "failed (see the server logs)";
    }
  }
  // A failure still answers 500, so the scheduler's history shows something went wrong.
  return Response.json(results, { status: failed ? 500 : 200 });
}
