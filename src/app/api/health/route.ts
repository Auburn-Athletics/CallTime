import { systemStatus } from "@/lib/status";

export const dynamic = "force-dynamic";

/**
 * For an uptime monitor: 200 when the site and its database answer, 503 when not.
 * With ?strict=1 it also answers 503 when the 5-minute reminder run is late or email isn't set up,
 * so a monitor that only looks at the status code catches those too (Jake, 2026-11-26).
 */
export async function GET(req?: Request) {
  const s = await systemStatus();
  const strict = req ? new URL(req.url).searchParams.get("strict") === "1" : false;
  const ok = strict ? s.database && s.reminders && s.email : s.database;
  return Response.json(
    { ok, database: s.database, reminders: s.reminders, email: s.email, lastReminderRun: s.lastRun, ms: s.ms },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
