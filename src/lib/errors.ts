import "server-only";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { errorLog, people } from "@/db/schema";
import { isDemo } from "@/lib/demo-mode";
import { sendEmail } from "@/lib/email";
import { inbox } from "@/lib/inbox";
import { allowHit } from "@/lib/rate-limit";
import { addMinutes, formatDay, formatTime, nowLocal } from "@/lib/time";

/**
 * Error logging (Jake, 2026-10-25). Errors on the server (from instrumentation.ts) and in
 * people's browsers (from the error pages, through /api/client-error) are saved for 30 days
 * and listed under Admin settings › Errors. Jake gets an email when they happen, at most one
 * every 30 minutes, so a broken page on game day doesn't go unnoticed.
 */
// ERRORS_EMAIL, else FEEDBACK_EMAIL, else ADMIN_EMAIL (src/lib/inbox.ts); none set: no alert email.
const ALERT_MINUTES = 30;
const KEEP_DAYS = 30;

export type ErrorSource = "server" | "browser";
export type ErrorEntry = { id: number; at: string; source: string; path: string | null; message: string; digest: string | null; personName: string | null };

/** Saves an error and maybe emails Jake. Never throws: logging must not cause a second failure. */
export async function logError(entry: { source: ErrorSource; message: string; path?: string | null; digest?: string | null; personId?: number | null }) {
  try {
    const db = await getDb();
    const at = nowLocal();
    const message = entry.message.slice(0, 2000) || "Unknown error";
    await db.insert(errorLog).values({
      at,
      source: entry.source,
      path: entry.path?.slice(0, 500) ?? null,
      message,
      digest: entry.digest?.slice(0, 100) ?? null,
      personId: entry.personId ?? null,
    });
    if (isDemo() || !(await allowHit("alert:errors", 1, ALERT_MINUTES * 60))) return;
    // Old entries are cleared when an alert goes out, which is often enough to keep the table small.
    await db.delete(errorLog).where(lt(errorLog.at, addMinutes(at, -KEEP_DAYS * 24 * 60)));
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(errorLog)
      .where(gte(errorLog.at, addMinutes(at, -60)));
    const link = process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}/admin/errors` : "Admin settings › Errors";
    const to = inbox("ERRORS_EMAIL", "FEEDBACK_EMAIL");
    if (!to) return;
    await sendEmail(
      to,
      `CallTime error: ${message.slice(0, 80)}`,
      [
        `An error happened in CallTime ${entry.source === "browser" ? "in someone's browser" : "on the server"} at ${formatDay(at)} ${formatTime(at)}.`,
        "",
        `Page: ${entry.path || "unknown"}`,
        `Error: ${message}`,
        entry.digest ? `Error code: ${entry.digest}` : null,
        "",
        `${n} ${n === 1 ? "error" : "errors"} in the last hour. You won't get another of these emails for ${ALERT_MINUTES} minutes.`,
        `See them all: ${link}`,
      ]
        .filter((l) => l != null)
        .join("\n"),
    );
  } catch (error) {
    console.error("Couldn't save the error:", error);
  }
}

/** The newest errors first, 100 at a time. */
export async function listErrors(opts: { before?: number; limit?: number } = {}): Promise<ErrorEntry[]> {
  const db = await getDb();
  return db
    .select({
      id: errorLog.id,
      at: errorLog.at,
      source: errorLog.source,
      path: errorLog.path,
      message: errorLog.message,
      digest: errorLog.digest,
      personName: people.name,
    })
    .from(errorLog)
    .leftJoin(people, eq(people.id, errorLog.personId))
    .where(and(opts.before ? lt(errorLog.id, opts.before) : undefined))
    .orderBy(desc(errorLog.id))
    .limit(opts.limit ?? 100);
}

/** How many errors were saved in the last `days` days. */
export async function errorCount(days: number) {
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(errorLog)
    .where(gte(errorLog.at, addMinutes(nowLocal(), -days * 24 * 60)));
  return n;
}
