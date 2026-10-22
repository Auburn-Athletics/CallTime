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
  const { markReminderRun } = await import("@/lib/status");
  const run = () => {
    markReminderRun().catch((e) => console.error("Status mark failed:", e));
    sendShiftReminders().catch((e) => console.error("Shift reminders failed:", e));
    sendPollResults().catch((e) => console.error("Poll results failed:", e));
    sendWeekAhead().catch((e) => console.error("The Week Ahead failed:", e));
    sendCertReminders().catch((e) => console.error("Certification reminders failed:", e));
    sendChangesEmail().catch((e) => console.error("What Changed This Week failed:", e));
  };
  setTimeout(run, 15_000);
  setInterval(run, 5 * 60_000);
}
