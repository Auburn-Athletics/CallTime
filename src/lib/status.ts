import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { emailConfigured } from "@/lib/email";
import { isDemo } from "@/lib/demo-mode";
import { addMinutes, nowLocal } from "@/lib/time";

/**
 * The status page and health check (Jake, 2026-10-21): whether the site can reach its database,
 * and whether the 5-minute reminder run (shift reminders, emails, Backup Clock-Out) is still
 * coming. An uptime monitor can watch /api/health and warn before crews notice.
 */

const LAST_RUN_KEY = "lastReminderRun";
/** The reminder run counts as late after this long without one. */
const LATE_MINUTES = 15;

/** Called by each reminder run. */
export async function markReminderRun(now = nowLocal()) {
  const db = await getDb();
  await db
    .insert(appSettings)
    .values({ key: LAST_RUN_KEY, value: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: now } });
}

export async function systemStatus(now = nowLocal()) {
  const started = Date.now();
  let database = false;
  let lastRun: string | null = null;
  try {
    const db = await Promise.race([getDb(), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]);
    await Promise.race([db.execute(sql`select 1`), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]);
    database = true;
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, LAST_RUN_KEY));
    lastRun = row?.value ?? null;
  } catch (e) {
    console.error("Status check:", e);
  }
  // The demo site doesn't send anything, so its reminder run isn't watched.
  const reminders = isDemo() ? true : !!lastRun && lastRun >= addMinutes(now, -LATE_MINUTES);
  return { database, reminders, lastRun, email: isDemo() || emailConfigured(), ms: Date.now() - started };
}
