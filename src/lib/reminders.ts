import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { events, positions, shiftReminders, shifts, timePunches } from "@/db/schema";
import { forgotClockOut } from "@/lib/clock";
import { notify } from "@/lib/notify";
import { addMinutes as later, formatDay, formatTime, nowLocal } from "@/lib/time";

/**
 * Sends "your shift starts in 24 hours" and "in 60 minutes" reminders that are
 * due, once each, to people on published shifts. Runs every few minutes (see
 * instrumentation.ts, or a cron calling /api/cron/reminders).
 */
export async function sendShiftReminders(now = nowLocal()) {
  const db = await getDb();
  const upcoming = await db
    .select({
      id: shifts.id,
      personId: shifts.personId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      positionName: positions.name,
    })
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
  const done = await db
    .select()
    .from(shiftReminders)
    .where(
      inArray(
        shiftReminders.shiftId,
        upcoming.map((s) => s.id),
      ),
    );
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
    const when = soon
      ? `at ${formatTime(s.startsAt)}`
      : `${s.startsAt.slice(0, 10) === now.slice(0, 10) ? "today" : formatDay(s.startsAt)} at ${formatTime(s.startsAt)}`;
    await notify(personId, kind, {
      subject: soon ? "Your shift starts in less than an hour" : "Your shift is coming up",
      text: `${s.title}, ${s.positionName}, starts ${when} (until ${formatTime(s.endsAt)}).`,
    });
    count++;
  }
  return count + (await sendClockOutReminders(now));
}

/** Tells people still on the clock long after their shift (see forgotClockOut) to clock out, once per clock-in. */
export async function sendClockOutReminders(now = nowLocal()) {
  const db = await getDb();
  const open = await db
    .select({
      id: timePunches.id,
      personId: timePunches.personId,
      clockIn: timePunches.clockIn,
      clockOut: timePunches.clockOut,
      shiftEnd: shifts.endsAt,
    })
    .from(timePunches)
    .leftJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .where(and(isNull(timePunches.clockOut), isNull(timePunches.remindedAt)));
  let count = 0;
  for (const p of open.filter((p) => forgotClockOut(p, now))) {
    // Marked first, so two reminder runs at once can't both send it.
    const [mine] = await db
      .update(timePunches)
      .set({ remindedAt: now })
      .where(and(eq(timePunches.id, p.id), isNull(timePunches.remindedAt)))
      .returning({ id: timePunches.id });
    if (!mine) continue;
    await notify(p.personId, "clockout", {
      subject: "You're still clocked in",
      text: `You clocked in ${formatDay(p.clockIn)} at ${formatTime(p.clockIn)}${p.shiftEnd ? ` and your shift ended at ${formatTime(p.shiftEnd)}` : ""}. Clock out from your dashboard or My schedule, or ask an administrator to fix your time.`,
    });
    count++;
  }
  return count;
}
