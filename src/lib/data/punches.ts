import "server-only";
import { listPositions, listShowTypes } from "./catalog";
import { inDepartment, peopleInDepartment } from "@/lib/department";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { gameRate, personRate } from "@/lib/pay";
import {
  eventPayRates,
  events,
  people,
  personPhotos,
  personPositions,
  positions,
  shifts,
  showTypePositions,
  showTypes,
  timePunches,
  leaveRequests,
  type Person,
} from "@/db/schema";
import { addDays, addMinutes, hoursBetween } from "@/lib/time";

export type Punch = {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  clockIn: string;
  clockOut: string | null;
  source: string;
  notes: string | null;
  approvedAt: string | null;
  showTypeId: number | null;
  shiftId: number | null;
  eventId: number | null;
  title: string | null;
  showTypeName: string | null;
  positionId: number | null;
  positionName: string | null;
  shiftStart: string | null;
  shiftEnd: string | null;
  /** Finished breaks in seconds, and a break going on now (Jake, 2026-10-15). */
  breakSeconds: number;
  breakStartedAt: string | null;
  /** Minutes east of UTC when clocked in and out live (migration 0063); empty for times typed by hand. */
  clockInOffset: number | null;
  clockOutOffset: number | null;
};

/**
 * Clock-ins that started in [fromDay, toDay), newest first, optionally for one
 * person. With includeOpen, also anyone still on the clock from before fromDay.
 */
export async function punchesBetween(
  fromDay: string,
  toDay: string,
  opts: { personId?: number; includeOpen?: boolean; finishedOnly?: boolean; approved?: boolean } = {},
): Promise<Punch[]> {
  const db = await getDb();
  const inRange = and(gte(timePunches.clockIn, `${fromDay} 00:00:00`), lt(timePunches.clockIn, `${toDay} 00:00:00`));
  const rows = await db
    .select({
      id: timePunches.id,
      personId: timePunches.personId,
      firstName: people.firstName,
      lastName: people.lastName,
      clockIn: timePunches.clockIn,
      clockOut: timePunches.clockOut,
      source: timePunches.source,
      notes: timePunches.notes,
      approvedAt: timePunches.approvedAt,
      breakSeconds: timePunches.breakSeconds,
      breakStartedAt: timePunches.breakStartedAt,
      clockInOffset: timePunches.clockInOffset,
      clockOutOffset: timePunches.clockOutOffset,
      punchShowTypeId: timePunches.showTypeId,
      punchPositionId: timePunches.positionId,
      shiftId: timePunches.shiftId,
      eventId: events.id,
      title: events.title,
      eventShowTypeId: events.showTypeId,
      shiftPositionId: shifts.positionId,
      shiftStart: shifts.startsAt,
      shiftEnd: shifts.endsAt,
    })
    .from(timePunches)
    .innerJoin(people, eq(people.id, timePunches.personId))
    .leftJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .leftJoin(events, eq(events.id, shifts.eventId))
    .where(
      and(
        opts.includeOpen ? or(inRange, and(isNull(timePunches.clockOut), lt(timePunches.clockIn, `${fromDay} 00:00:00`))) : inRange,
        opts.personId ? eq(timePunches.personId, opts.personId) : undefined,
        opts.finishedOnly ? isNotNull(timePunches.clockOut) : undefined,
        opts.approved === undefined ? undefined : opts.approved ? isNotNull(timePunches.approvedAt) : isNull(timePunches.approvedAt),
        await inDepartment(timePunches.departmentId),
      ),
    )
    .orderBy(desc(timePunches.clockIn));
  const [photos, positionRows, typeRows] = await Promise.all([
    db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos),
    listPositions(),
    listShowTypes(),
  ]);
  const positionName = new Map(positionRows.map((p) => [p.id, p.name]));
  const typeName = new Map(typeRows.map((t) => [t.id, t.name]));
  return rows.map(({ punchShowTypeId, punchPositionId, eventShowTypeId, shiftPositionId, ...r }) => {
    const pos = punchPositionId ?? shiftPositionId;
    const type = punchShowTypeId ?? eventShowTypeId;
    return {
      ...r,
      photoVersion: photos.find((p) => p.personId === r.personId)?.updatedAt ?? null,
      showTypeId: type ?? null,
      positionId: pos ?? null,
      positionName: pos ? (positionName.get(pos) ?? null) : null,
      showTypeName: type ? (typeName.get(type) ?? null) : null,
    };
  });
}

/** Clock-ins that started on a day, plus anyone still on the clock from before it. */
export function punchesFor(day: string) {
  return punchesBetween(day, addDays(day, 1), { includeOpen: true });
}

/** The person's open punch, if they are on the clock. */
export async function openPunch(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(timePunches)
    .where(and(eq(timePunches.personId, personId), isNull(timePunches.clockOut)))
    .orderBy(desc(timePunches.clockIn))
    .limit(1);
  return row ?? null;
}

/**
 * The shift a clock-in at `at` is most likely for: the person's published or
 * assigned shift that is under way, or starts within the next three hours.
 */
export async function shiftToClockInto(personId: number, at: string) {
  const db = await getDb();
  const limit = addMinutes(at, 180);
  const [row] = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(eq(shifts.personId, personId), lt(shifts.startsAt, limit), gt(shifts.endsAt, at), inArray(shifts.status, ["offered", "confirmed"])))
    .orderBy(asc(shifts.startsAt))
    .limit(1);
  return row?.id ?? null;
}

export type LeaveRow = {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  startDay: string;
  endDay: string;
  notes: string | null;
  status: "pending" | "approved" | "denied" | "cancelled";
  createdAt: string;
  decidedAt: string | null;
  /** Shifts the person is on during the leave, for the approver to see. */
  conflicts: { eventId: number; title: string; positionName: string; startsAt: string }[];
};

/** Leave requests, newest first, each with the shifts it overlaps. */
export async function listLeave(opts: { personId?: number; status?: LeaveRow["status"] } = {}): Promise<LeaveRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: leaveRequests.id,
      personId: leaveRequests.personId,
      firstName: people.firstName,
      lastName: people.lastName,
      startDay: leaveRequests.startDay,
      endDay: leaveRequests.endDay,
      notes: leaveRequests.notes,
      status: leaveRequests.status,
      createdAt: leaveRequests.createdAt,
      decidedAt: leaveRequests.decidedAt,
    })
    .from(leaveRequests)
    .innerJoin(people, eq(people.id, leaveRequests.personId))
    .where(
      and(
        // Someone's own leave is all of it; the Leave page lists the department's people, so a person in two
        // departments shows in both and either administrator can approve (Jake, 2026-11-01).
        opts.personId ? eq(leaveRequests.personId, opts.personId) : await peopleInDepartment(leaveRequests.personId),
        opts.status ? eq(leaveRequests.status, opts.status) : undefined,
      ),
    )
    .orderBy(desc(leaveRequests.createdAt));
  const photos = await db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos);
  const out: LeaveRow[] = [];
  for (const r of rows) {
    const conflicts = await db
      .select({ eventId: events.id, title: events.title, positionName: positions.name, startsAt: shifts.startsAt })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(positions, eq(positions.id, shifts.positionId))
      .where(
        and(
          eq(shifts.personId, r.personId),
          inArray(shifts.status, ["offered", "confirmed"]),
          gte(shifts.startsAt, `${r.startDay} 00:00:00`),
          lt(shifts.startsAt, `${addDays(r.endDay, 1)} 00:00:00`),
        ),
      )
      .orderBy(asc(shifts.startsAt));
    out.push({ ...r, photoVersion: photos.find((p) => p.personId === r.personId)?.updatedAt ?? null, conflicts });
  }
  return out;
}

export type ScheduledRow = {
  shiftId: number;
  personId: number;
  firstName: string;
  lastName: string;
  type: Person["type"];
  employeeTypeId: Person["employeeTypeId"];
  eventId: number;
  title: string;
  showTypeId: number | null;
  showTypeName: string | null;
  showTypeColor: string | null;
  positionId: number;
  positionName: string;
  startsAt: string;
  endsAt: string;
  hours: number;
  /** Whether it's on the published schedule. */
  published: boolean;
};

/**
 * Every shift with someone in it that starts in [fromDay, toDay), across all
 * show types and positions. Declined shifts aren't counted.
 */
export async function scheduledHours(fromDay: string, toDay: string, personId?: number): Promise<ScheduledRow[]> {
  const db = await getDb();
  const rows = await db
    .select({
      shiftId: shifts.id,
      personId: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
      type: people.type,
      employeeTypeId: people.employeeTypeId,
      eventId: events.id,
      title: events.title,
      showTypeId: events.showTypeId,
      showTypeName: showTypes.name,
      showTypeColor: showTypes.color,
      positionId: positions.id,
      positionName: positions.name,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      publishedAt: shifts.publishedAt,
    })
    .from(shifts)
    .innerJoin(people, eq(people.id, shifts.personId))
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(
      and(
        or(eq(shifts.status, "confirmed"), eq(shifts.status, "offered")),
        gte(shifts.startsAt, `${fromDay} 00:00:00`),
        lt(shifts.startsAt, `${toDay} 00:00:00`),
        // A no-show or excused shift wasn't worked, so it isn't paid or counted (Jake, 2026-11-13).
        isNull(shifts.attendance),
        personId ? eq(shifts.personId, personId) : undefined,
        await inDepartment(events.departmentId),
      ),
    )
    .orderBy(asc(shifts.startsAt), asc(people.lastName));
  return rows.map(({ publishedAt, ...r }) => ({ ...r, hours: hoursBetween(r.startsAt, r.endsAt), published: publishedAt != null }));
}

/**
 * Every position with its hourly rate, the show types that use it, and the
 * active staff approved for it with their own rates.
 */
export async function positionRates() {
  const db = await getDb();
  const [list, links, types, staff] = await Promise.all([
    listPositions(),
    db.select().from(showTypePositions),
    listShowTypes(),
    db
      .select({
        positionId: personPositions.positionId,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        type: people.type,
        hourlyRateCents: personPositions.hourlyRateCents,
        vbRateCents: personPositions.vbRateCents,
        linearRateCents: personPositions.linearRateCents,
        footballRateCents: personPositions.footballRateCents,
        wepAvRateCents: personPositions.wepAvRateCents,
        extraRates: personPositions.extraRates,
      })
      .from(personPositions)
      .innerJoin(people, eq(people.id, personPositions.personId))
      .where(and(eq(people.active, true), eq(people.approved, true)))
      .orderBy(asc(people.lastName), asc(people.firstName)),
  ]);
  return list.map((p) => ({
    ...p,
    showTypes: types.filter((t) => links.some((l) => l.positionId === p.id && l.showTypeId === t.id)),
    staff: staff.filter((s) => s.positionId === p.id),
  }));
}

/**
 * The rate a person is paid for a position in a show type: Linear or Football
 * per game, VB or Digital per hour
 * (src/lib/pay.ts). Their own rate wins, else the position's. Null when
 * neither is set.
 */
export async function payRateLookup() {
  const db = await getDb();
  const [own, list, staff, games] = await Promise.all([
    db.select().from(personPositions),
    listPositions(),
    db.select({ id: people.id, type: people.type, employeeTypeId: people.employeeTypeId, pscRateCents: people.pscRateCents }).from(people),
    db.select().from(eventPayRates),
  ]);
  const mine = new Map(own.map((r) => [`${r.personId}:${r.positionId}`, r]));
  const who = new Map(staff.map((p) => [p.id, p]));
  const base = new Map(list.map((p) => [p.id, p]));
  const forGame = new Map(games.map((g) => [`${g.eventId}:${g.positionId}`, g.rateCents]));
  return (personId: number | null, positionId: number | null, showTypeName: string | null | undefined, eventId?: number | null) => {
    if (positionId == null) return null;
    const m = personId == null ? undefined : mine.get(`${personId}:${positionId}`);
    const b = base.get(positionId);
    const person = personId == null ? undefined : who.get(personId);
    // Pay for This Game wins over everyone's usual rate for that position on that game.
    const special = eventId == null ? undefined : forGame.get(`${eventId}:${positionId}`);
    if (special != null) return gameRate(person, showTypeName, b, special);
    return personRate(person, showTypeName, m, b, person?.pscRateCents);
  };
}

/** Pay for This Game rates on these games, by event id then position id. */
export async function gamePayRates(eventIds: number[]) {
  if (!eventIds.length) return new Map<number, Map<number, number>>();
  const db = await getDb();
  const rows = await db.select().from(eventPayRates).where(inArray(eventPayRates.eventId, eventIds));
  const out = new Map<number, Map<number, number>>();
  for (const r of rows) out.set(r.eventId, (out.get(r.eventId) ?? new Map()).set(r.positionId, r.rateCents));
  return out;
}

/** Someone's most recent shifts that started before `beforeDay`, newest first. */
/** Shifts before a day, or (given a date and time) every shift that has ended by then, newest first. */
export async function recentShiftsFor(
  personId: number,
  beforeDay: string,
  limit = 10,
  /**
   * `approved`: only shifts they clocked out of and an administrator approved (Dec 7 list, Jake: a shift isn't in Past
   * Shifts until then). `waiting`: the other ended shifts, still to clock out of or to be approved.
   */
  only?: "approved" | "waiting",
) {
  const db = await getDb();
  // The shift has a clock-in that was clocked out and approved (editing a punch's times clears its approval).
  const done = sql`exists (select 1 from time_punches tp where tp.shift_id = ${shifts.id} and tp.clock_out is not null and tp.approved_at is not null)`;
  const clockedIn = sql`exists (select 1 from time_punches tp where tp.shift_id = ${shifts.id})`;
  // Clocked out already, so all that's left is the administrator's approval (Dec 7 list, Jake).
  const clockedOut = sql`exists (select 1 from time_punches tp where tp.shift_id = ${shifts.id} and tp.clock_out is not null)`;
  return db
    .select({
      id: shifts.id,
      eventId: events.id,
      title: events.title,
      positionId: shifts.positionId,
      positionName: positions.name,
      status: shifts.status,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      showTypeId: events.showTypeId,
      clockedIn: sql<boolean>`${clockedIn}`,
      clockedOut: sql<boolean>`${clockedOut}`,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      and(
        eq(shifts.personId, personId),
        // Ended shifts count as past as soon as they end, not the next day (Nov 27 list, Jake).
        beforeDay.length > 10 ? lte(shifts.endsAt, beforeDay) : lt(shifts.startsAt, `${beforeDay} 00:00:00`),
        only === "approved" ? done : only === "waiting" ? sql`not ${done}` : undefined,
        // Waiting shifts are the recent ones, not every old shift nobody clocked in for.
        only === "waiting" ? gte(shifts.endsAt, `${addDays(beforeDay.slice(0, 10), -14)} 00:00:00`) : undefined,
      ),
    )
    .orderBy(desc(shifts.startsAt))
    .limit(limit);
}
