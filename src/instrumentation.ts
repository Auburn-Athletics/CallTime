// Runs once when the server starts. On a long-running server (npm start) it
// checks for due shift reminders every 5 minutes. Hosts that stop idle servers
// should call /api/cron/reminders on a schedule instead (set CRON_SECRET).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.REMINDERS_TIMER === "off" || process.env.NEXT_PHASE === "phase-production-build") return;
  // Vercel stops idle servers, so there the scheduler's calls to /api/cron/reminders do this job, and a
  // second timer on each server copy could send the same email twice (2026-10-22).
  if (process.env.VERCEL) return;
  const { sendShiftReminders } = await import("@/lib/reminders");
  const { sendPollResults } = await import("@/lib/polls");
  const { sendWeekAhead } = await import("@/lib/week-ahead");
  const { sendCertReminders } = await import("@/lib/certifications");
  const { sendChangesEmail } = await import("@/lib/changes-email");
  const { checkAchievements } = await import("@/lib/achievements");
  const { sendBirthdayGreetings } = await import("@/lib/birthday-wishes");
  const { markReminderRun } = await import("@/lib/status");
  const { rotateExpiredScheduleLinks } = await import("@/lib/schedule-link");
  const run = () => {
    markReminderRun().catch((e) => console.error("Status mark failed:", e));
    sendShiftReminders().catch((e) => console.error("Shift reminders failed:", e));
    sendPollResults().catch((e) => console.error("Poll results failed:", e));
    sendWeekAhead().catch((e) => console.error("The Week Ahead failed:", e));
    sendCertReminders().catch((e) => console.error("Certification reminders failed:", e));
    sendChangesEmail().catch((e) => console.error("What Changed This Week failed:", e));
    checkAchievements().catch((e) => console.error("Achievements failed:", e));
    sendBirthdayGreetings().catch((e) => console.error("Birthday greetings failed:", e));
    rotateExpiredScheduleLinks().catch((e) => console.error("My schedule link rotation failed:", e));
  };
  setTimeout(run, 15_000);
  setInterval(run, 5 * 60_000);
}

/**
 * Next.js calls this for every error on the server: pages, server actions and API routes
 * (2026-10-25). It's saved for Admin settings › Errors and emailed to Jake (src/lib/errors.ts).
 */
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string; headers: Record<string, string | string[] | undefined> },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { logError } = await import("@/lib/errors");
    const { readSessionToken, SESSION_COOKIE } = await import("@/lib/session-token");
    const cookie = String(request.headers.cookie ?? "");
    const session = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookie)?.[1];
    const e = error instanceof Error ? (error as Error & { digest?: string }) : null;
    // A failed database query's message lists the values it was sent (emails, codes); keep only the reason and the start of the query.
    const reason = e?.message.startsWith("Failed query:")
      ? `Database: ${e.cause instanceof Error ? e.cause.message : "query failed"} (${e.message.split("\n")[0].slice(14, 120)}…)`
      : e && `${e.name === "Error" ? "" : `${e.name}: `}${e.message}`;
    await logError({
      source: "server",
      message: reason ?? String(error),
      // Without the query (it can hold a sign-up code or the cron key) or a private My schedule link.
      path: `${request.method} ${request.path.split("?")[0].replace(/\/my\/[0-9a-f]{32}/, "/my/…")}`,
      digest: e?.digest ?? null,
      personId: session ? readSessionToken(decodeURIComponent(session)) : null,
    });
  } catch (e) {
    console.error("Error logging failed:", e);
  }
}
