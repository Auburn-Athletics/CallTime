import { clocksIn } from "@/lib/employee-types";
import "server-only";
import { positionOrder } from "./catalog";
import { openPunch } from "./punches";
import { inDepartment } from "@/lib/department";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, notInArray } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, personPositions, positions, shifts, timePunches } from "@/db/schema";
import { addMinutes, formatTime } from "@/lib/time";
import { breakSecondsOf, workedHours } from "@/lib/clock";
import { autoClockOutOn } from "@/lib/settings";
import { rules } from "@/lib/rules";

export type ClockState = {
  now: string;
  /** On the clock: when they clocked in and for which position. */
  open: {
    clockIn: string;
    positionName: string | null;
    /** The game and position, to start the clock-out note with (Jake, 2026-10-16). */
    suggestedNote: string;
    /** Seconds worked so far, not counting breaks. */
    elapsedSeconds: number;
    /** When the break they're on now started (Jake, 2026-10-15); the timer stays still until they clock back in. */
    onBreakSince: string | null;
    breakSeconds: number;
    /** When the shift they clocked in for ends, for the scoreboard's progress bar (null with no shift). */
    shiftEndsAt: string | null;
    /** Clocked in without a shift (Nov 27 list, Jake): the card says so plainly. */
    noShift: boolean;
    /** A shift of theirs that has started while they're on the clock without it, which Time Clock lists as missing. */
    missedShift: string | null;
  } | null;
  /** Their current or next shift today or later that they haven't clocked in for yet. */
  shift: {
    id: number;
    title: string;
    startsAt: string;
    endsAt: string;
    positionId: number;
    positionName: string;
    opensAt: string;
    /** How many minutes before the shift clock in opens (Admin settings); null = any time on the shift's day. */
    earlyMinutes: number | null;
    canClockIn: boolean;
  } | null;
  /** The last finished clock-in, today. */
  lastOut: { clockIn: string; clockOut: string; approved: boolean } | null;
  /** Positions they're approved to work. */
  positions: { id: number; name: string }[];
  /**
   * Office Hours and training: their hourly-only positions, which schedulers
   * and administrators clock in for any time, with no shift (Jake, 2026-10-13).
   */
  anytime: { id: number; name: string }[];
  /** Auto Clock-Out is on, so clocking in starts location checks (said up front, before the phone asks). */
  checksLocation: boolean;
};

/** Whether this person clocks themselves in at all: students, TES and PSC do; full-time staff and administrators never do. */
export const clocksSelfIn = (me: { role: string; type: string } | undefined) => !!me && me.role !== "admin" && clocksIn(me.type);

/** Everything the clock card needs for one person. */
export async function clockState(personId: number, now: string): Promise<ClockState> {
  const db = await getDb();
  const open = await openPunch(personId);
  const [me] = await db.select({ role: people.role, type: people.type }).from(people).where(eq(people.id, personId));
  const positionsRows = await db
    .select({ id: positions.id, name: positions.name, hourlyOnly: positions.hourlyOnly })
    .from(personPositions)
    .innerJoin(positions, eq(positions.id, personPositions.positionId))
    .where(eq(personPositions.personId, personId))
    .orderBy(...positionOrder);
  const punched = db
    .select({ id: timePunches.shiftId })
    .from(timePunches)
    .where(and(eq(timePunches.personId, personId), isNotNull(timePunches.shiftId)));
  const [next] = await db
    .select({
      id: shifts.id,
      title: events.title,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      positionId: shifts.positionId,
      positionName: positions.name,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      and(
        eq(shifts.personId, personId),
        inArray(shifts.status, ["offered", "confirmed"]),
        gt(shifts.endsAt, now),
        // Shifts they already clocked in for are done.
        notInArray(shifts.id, punched),
      ),
    )
    .orderBy(asc(shifts.startsAt))
    .limit(1);
  const [last] = await db
    .select()
    .from(timePunches)
    .where(and(eq(timePunches.personId, personId), isNotNull(timePunches.clockOut), gte(timePunches.clockOut, `${now.slice(0, 10)} 00:00:00`)))
    .orderBy(desc(timePunches.clockOut))
    .limit(1);
  const openPosition = open?.positionId ? (positionsRows.find((p) => p.id === open.positionId)?.name ?? null) : null;
  const [openEvent] = open?.shiftId
    ? await db
        .select({ title: events.title, endsAt: shifts.endsAt })
        .from(shifts)
        .innerJoin(events, eq(events.id, shifts.eventId))
        .where(eq(shifts.id, open.shiftId))
    : [];
  // Clock in opens a set number of minutes before the shift, or with "Any Time", at the start of its day.
  const earlyMinutes = rules().clockInEarly;
  const opensAt = next ? (earlyMinutes === null ? `${next.startsAt.slice(0, 10)} 00:00:00` : addMinutes(next.startsAt, -earlyMinutes)) : null;
  return {
    now,
    open: open
      ? {
          clockIn: open.clockIn,
          positionName: openPosition,
          suggestedNote: [openEvent?.title, openPosition].filter(Boolean).join(" · "),
          elapsedSeconds: Math.round(workedHours(open, now) * 3600),
          onBreakSince: open.breakStartedAt,
          breakSeconds: breakSecondsOf(open, now),
          shiftEndsAt: openEvent?.endsAt ?? null,
          noShift: !open.shiftId,
          missedShift: !open.shiftId && next && next.startsAt <= now ? `${next.title}, ${next.positionName} at ${formatTime(next.startsAt)}` : null,
        }
      : null,
    // Full-time staff don't clock in (Nov 30 list, Jake): no clock card for their shifts.
    // Dec 2 list (Jake): admins never clock in either, and neither do full-time staff for Office Hours (no "anytime" clock-in).
    shift: next && opensAt && clocksSelfIn(me) ? { ...next, opensAt, earlyMinutes, canClockIn: opensAt <= now } : null,
    lastOut: last ? { clockIn: last.clockIn, clockOut: last.clockOut!, approved: !!last.approvedAt } : null,
    positions: positionsRows.map(({ id, name }) => ({ id, name })),
    checksLocation: await autoClockOutOn(),
    anytime: me && me.role !== "employee" && clocksSelfIn(me) ? positionsRows.filter((p) => p.hourlyOnly).map(({ id, name }) => ({ id, name })) : [],
  };
}

/** Finished clock-ins not yet approved, with what they were for: the Time Clock tab's count. */
export async function clockOutsWaiting() {
  const db = await getDb();
  return db
    .select({
      id: timePunches.id,
      clockIn: timePunches.clockIn,
      showTypeId: timePunches.showTypeId,
      positionId: timePunches.positionId,
      shiftPosition: shifts.positionId,
      eventShowType: events.showTypeId,
    })
    .from(timePunches)
    .leftJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .leftJoin(events, eq(events.id, shifts.eventId))
    .where(and(isNotNull(timePunches.clockOut), isNull(timePunches.approvedAt), await inDepartment(timePunches.departmentId)));
}

export type OpenShiftOffer = {
  shiftId: number;
  eventId: number;
  title: string;
  positionId: number;
  positionName: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  spots: number;
  /** Length of the shift in hours. */
  hours: number;
  /** Hours the person has left that week under their limit (null: no limit). */
  hoursLeft: number | null;
  /** Set when a coworker released the shift (rather than it being posted open). */
  released?: { byName: string; note: string | null };
  /** The person already asked for it, and it's waiting for an administrator to approve. */
  requested: boolean;
};
