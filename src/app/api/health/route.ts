import { systemStatus } from "@/lib/status";

export const dynamic = "force-dynamic";

/** For an uptime monitor: 200 when the site and its database answer, 503 when not. */
export async function GET() {
  const s = await systemStatus();
  return Response.json(
    { ok: s.database, database: s.database, reminders: s.reminders, lastReminderRun: s.lastRun, ms: s.ms },
    { status: s.database ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
