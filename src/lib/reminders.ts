import "server-only";
import { and, eq, gt, inArray, isNotNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { events, positions, shiftReminders, shifts } from "@/db/schema";
import { notify } from "@/lib/notify";
import { formatDay, formatTime, nowLocal, toDate, toLocal } from "@/lib/time";

const later = (local: string, minutes: number) => toLocal(new Date(toDate(local).getTime() + minutes * 60_000));

/**
 * Sends "your shift starts in 24 hours" and "in 60 minutes" reminders that are
 * due, once each, to people on published shifts. Runs every few minutes (see
 * instrumentation.ts, or a cron calling /api/cron/reminders).
 */
export async function sendShiftReminders(now = nowLocal()) {
  const db = await getDb();
  const upcoming = await db
    .select({ id: shifts.id, personId: shifts.personId, startsAt: shifts.startsAt, endsAt: shifts.endsAt, title: events.title, positionName: positions.name })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      and(
        isNotNull(shifts.personId),
        isNotNull(shifts.publishedAt),
        inArray(shifts.status, ["offered", "confirmed"]),
        gt(shifts.startsAt, now),
        lte(shifts.startsAt, later(now, 24 * 60)),
      ),
    );
  if (!upcoming.length) return 0;
  const done = await db.select().from(shiftReminders).where(inArray(shiftReminders.shiftId, upcoming.map((s) => s.id)));
  const sent = (shiftId: number, personId: number, kind: "shift24h" | "shift60m") =>
    done.some((d) => d.shiftId === shiftId && d.personId === personId && d.kind === kind);

  let count = 0;
  for (const s of upcoming) {
    const personId = s.personId!;
    const soon = s.startsAt <= later(now, 60);
    // Within the hour only the 60-minute reminder goes out; otherwise the 24-hour one.
    const kind = soon ? "shift60m" : "shift24h";
    if (sent(s.id, personId, kind)) continue;
    await db.insert(shiftReminders).values({ shiftId: s.id, personId, kind, sentAt: now }).onConflictDoNothing();
    const when = soon ? `at ${formatTime(s.startsAt)}` : `${s.startsAt.slice(0, 10) === now.slice(0, 10) ? "today" : formatDay(s.startsAt)} at ${formatTime(s.startsAt)}`;
    await notify(personId, kind, {
      subject: soon ? "Your shift starts in less than an hour" : "Your shift is coming up",
      text: `${s.title}, ${s.positionName}, starts ${when} (until ${formatTime(s.endsAt)}).`,
    });
    count++;
  }
  return count;
}
