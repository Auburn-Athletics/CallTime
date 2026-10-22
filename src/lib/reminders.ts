import "server-only";
import { and, eq, gt, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, positions, shiftReminders, shifts, timePunches } from "@/db/schema";
import { endBreakAt, forgotClockOut } from "@/lib/clock";
import { audit } from "@/lib/audit";
import { features } from "@/lib/features";
import { backupClockOutMinutes } from "@/lib/settings";
import { rules } from "@/lib/rules";
import { notify } from "@/lib/notify";
import { addMinutes as later, formatDay, formatTime, nowLocal } from "@/lib/time";

/**
 * Sends the two shift reminders that are due, once each, to people on published
 * shifts: 24 hours and 60 minutes before unless the department picks other times
 * or turns one off (Admin settings › Notifications, Jake 2026-10-21). The first is
 * the "shift24h" alert and the second "shift60m", whatever their times. Runs every few minutes (see
 * instrumentation.ts, or a cron calling /api/cron/reminders).
 */
export async function sendShiftReminders(now = nowLocal()) {
  // Each part runs on its own, so a failed reminder can't stop the backup clock-out (2026-10-22).
  let count = 0;
  let failure: unknown = null;
  for (const job of [sendUpcomingShiftReminders, sendBackupClockOuts, sendClockOutReminders]) {
    try {
      count += await job(now);
    } catch (e) {
      console.error(`${job.name} failed:`, e);
      failure ??= e;
    }
  }
  if (failure) throw failure;
  return count;
}

async function sendUpcomingShiftReminders(now: string) {
  const db = await getDb();
  const { reminderFirst: first, reminderSecond: second } = rules();
  const ahead = Math.max(first ?? 0, second ?? 0);
  if (!ahead) return 0;
  const upcoming = await db
    .select({
      id: shifts.id,
      personId: shifts.personId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      venue: events.venue,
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
        lte(shifts.startsAt, later(now, ahead)),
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
    const soon = second !== null && s.startsAt <= later(now, second);
    // Inside the second reminder's time only the second goes out; otherwise the first, once it's due.
    if (!soon && (first === null || s.startsAt > later(now, first))) continue;
    const kind = soon ? "shift60m" : "shift24h";
    if (sent(s.id, personId, kind)) continue;
    // Claim it first: if another reminder run got here at the same moment, only one of them sends.
    const [claimed] = await db
      .insert(shiftReminders)
      .values({ shiftId: s.id, personId, kind, sentAt: now })
      .onConflictDoNothing()
      .returning({ shiftId: shiftReminders.shiftId });
    if (!claimed) continue;
    const when = soon
      ? `at ${formatTime(s.startsAt)}`
      : `${s.startsAt.slice(0, 10) === now.slice(0, 10) ? "today" : formatDay(s.startsAt)} at ${formatTime(s.startsAt)}`;
    try {
      await notify(personId, kind, {
        subject: soon ? (second === 60 ? "Your shift starts in less than an hour" : "Your shift starts soon") : "Your shift is coming up",
        text: `${s.title}, ${s.positionName}, starts ${when} (until ${formatTime(s.endsAt)}).`,
        shifts: [{ title: s.title, position: s.positionName, startsAt: s.startsAt, endsAt: s.endsAt, venue: s.venue }],
        starts: when,
        // One reminder per shift on the lock screen: the second one replaces the first.
        tag: `shift-${s.id}`,
      });
    } catch (e) {
      // One person's failed reminder doesn't stop everyone else's.
      console.error(`Reminder for shift ${s.id} failed:`, e);
      continue;
    }
    count++;
  }
  return count;
}

/**
 * The backup for Auto Clock-Out (Jake, 2026-10-16): anyone still on the clock a
 * set time after their shift ended (Admin settings › Scheduling) is clocked out
 * at the shift's end, even with CallTime closed. Clock-ins with no shift (Office
 * Hours) have no end, so they're left for the reminder and an administrator.
 */
export async function sendBackupClockOuts(now = nowLocal()) {
  const minutes = await backupClockOutMinutes();
  if (minutes == null || !features().clockIn || !features().autoClockOut) return 0;
  const db = await getDb();
  const open = await db
    .select({ punch: timePunches, shiftEnd: shifts.endsAt, title: events.title, positionName: positions.name, name: people.name })
    .from(timePunches)
    .innerJoin(people, eq(people.id, timePunches.personId))
    .innerJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(and(isNull(timePunches.clockOut), lte(shifts.endsAt, later(now, -minutes))));
  let count = 0;
  for (const { punch, shiftEnd, title, positionName, name } of open) {
    const at = punch.clockIn > shiftEnd ? punch.clockIn : shiftEnd;
    const note = `${title} · ${positionName} · Auto clocked out at the end of the shift`;
    const [done] = await db
      .update(timePunches)
      .set({ clockOut: at, notes: punch.notes ? `${punch.notes}\n${note}` : note, ...(punch.breakStartedAt ? endBreakAt(punch, at) : {}) })
      .where(and(eq(timePunches.id, punch.id), isNull(timePunches.clockOut)))
      .returning({ id: timePunches.id });
    if (!done) continue;
    await audit("punch.auto_out", `Auto clocked out ${name} at the end of their shift (${title}).`, {
      personId: punch.personId,
    });
    await notify(punch.personId, "clockout", {
      subject: "You were clocked out automatically",
      text: `You were still on the clock for ${title}, so you were clocked out at ${formatTime(at)}, when your shift ended. If you worked later, tell your administrator so they can fix your time.`,
    });
    count++;
  }
  return count;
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
