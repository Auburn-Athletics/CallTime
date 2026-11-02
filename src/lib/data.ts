import "server-only";
import { features } from "@/lib/features";
import { inDepartment, myDepartmentIds, peopleInDepartment } from "@/lib/department";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { gameRate, personRate, ratesOf } from "@/lib/pay";
import {
  documents,
  eventPayRates,
  events,
  people,
  personPhotos,
  personPositions,
  personPositionShowTypes,
  positions,
  shifts,
  showTypePositions,
  showTypeSportPositions,
  showTypeSports,
  showTypes,
  unavailability,
  availabilitySlots,
  notifications,
  timePunches,
  leaveRequests,
  pickupRequests,
  shiftReleases,
  personCertifications,
  positionCertifications,
  type Event,
  type Person,
  type Position,
  type ShiftStatus,
  type ShowType,
} from "@/db/schema";
import { blocks, occursOn } from "@/lib/availability";
import { addDays, addMinutes, dayKey, formatTime, hoursBetween, weekStart } from "@/lib/time";
import { breakSecondsOf, workedHours } from "@/lib/clock";
import { autoClockOutOn, personLimit, weeklyLimits } from "@/lib/settings";
import { rules } from "@/lib/rules";
import { type CertUntil, worksAt } from "@/lib/people";

export type ShiftRow = {
  id: number;
  eventId: number;
  positionId: number;
  positionName: string;
  personId: number | null;
  personName: string | null;
  status: ShiftStatus;
  startsAt: string;
  endsAt: string;
  seenAt: string | null;
  publishedAt: string | null;
  pickup: boolean;
  releasedById: number | null;
  releasedAt: string | null;
  releaseNote: string | null;
  releasedTo: number[] | null;
};

export type EventWithShifts = Event & { shifts: ShiftRow[] };

export type PersonWithPositions = Person & {
  positionIds: number[];
  /** Show types they're approved for in at least one position. */
  showTypeIds: number[];
  /** Show levels as "positionId:showTypeId" (see worksAt). */
  levelKeys: string[];
  photoVersion: string | null; // set when the person has a profile picture
  /** When their certifications for each position that requires some run out (see certCurrent). */
  certUntil: CertUntil;
};

// Positions are listed alphabetically, ignoring capitals, except that EIC - Field
// goes right in front of E2 (Jake, 2026-10-13).
const eicField = sql`lower(regexp_replace(${positions.name}, '[^a-zA-Z0-9]', '', 'g')) like 'eicfield%'`;
const positionOrder = [sql`case when ${eicField} then 'e2' else lower(${positions.name}) end`, sql`case when ${eicField} then 0 else 1 end`];

export async function listPositions(): Promise<Position[]> {
  const db = await getDb();
  return db
    .select()
    .from(positions)
    .where(await inDepartment(positions.departmentId))
    .orderBy(...positionOrder);
}

export async function listShowTypes(): Promise<ShowType[]> {
  const db = await getDb();
  // Alphabetical, ignoring capitals (Jake, 2026-10-13).
  return db
    .select()
    .from(showTypes)
    .where(await inDepartment(showTypes.departmentId))
    .orderBy(sql`lower(${showTypes.name})`);
}

/** Approved, active people by default: the ones a scheduler can put on shifts. */
export async function listPeople(opts: { includeInactive?: boolean; pendingOnly?: boolean } = {}): Promise<PersonWithPositions[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(people)
    .where(
      and(
        // Staff of the department this request works in (departments, phase 2).
        await peopleInDepartment(people.id),
        opts.pendingOnly ? eq(people.approved, false) : and(eq(people.approved, true), opts.includeInactive ? undefined : eq(people.active, true)),
      ),
    )
    .orderBy(asc(people.lastName), asc(people.firstName));
  const links = await db.select().from(personPositions);
  const levels = await db.select().from(personPositionShowTypes);
  const photos = await db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos);
  const certs = await certUntilFor();
  return rows.map((p) => ({
    ...p,
    certUntil: certs(p.id),
    photoVersion: photos.find((ph) => ph.personId === p.id)?.updatedAt ?? null,
    positionIds: links.filter((l) => l.personId === p.id).map((l) => l.positionId),
    ...levelsOf(levels.filter((l) => l.personId === p.id)),
  }));
}

/**
 * Who has the certifications each position requires, and until when (Jake, 2026-10-21).
 * Returns a lookup from person to their CertUntil.
 */
export async function certUntilFor(personId?: number) {
  const db = await getDb();
  const [required, held] = await Promise.all([
    db.select().from(positionCertifications),
    db
      .select({
        personId: personCertifications.personId,
        certificationId: personCertifications.certificationId,
        expiresOn: personCertifications.expiresOn,
      })
      .from(personCertifications)
      .where(personId ? eq(personCertifications.personId, personId) : undefined),
  ]);
  const needs = new Map<number, number[]>();
  for (const r of required) needs.set(r.positionId, [...(needs.get(r.positionId) ?? []), r.certificationId]);
  const mine = new Map<number, Map<number, string | null>>();
  for (const h of held) mine.set(h.personId, (mine.get(h.personId) ?? new Map()).set(h.certificationId, h.expiresOn));
  return (id: number): CertUntil => {
    const have = mine.get(id);
    const out: CertUntil = {};
    for (const [positionId, certIds] of needs) {
      let until: string | null = null;
      for (const c of certIds) {
        if (!have?.has(c)) {
          until = "";
          break;
        }
        const exp = have.get(c)!;
        if (exp && (until === null || exp < until)) until = exp;
      }
      out[positionId] = until;
    }
    return out;
  };
}

/** A person's show levels as "positionId:showTypeId" keys, and the show types they cover. */
function levelsOf(rows: { positionId: number; showTypeId: number }[]) {
  return { levelKeys: rows.map((l) => `${l.positionId}:${l.showTypeId}`), showTypeIds: [...new Set(rows.map((l) => l.showTypeId))] };
}

/** One person. `here` (the Staff pages) only finds them when they're in this request's department. */
export async function getPerson(id: number, opts: { here?: boolean } = {}) {
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, id), opts.here ? await peopleInDepartment(people.id) : undefined));
  if (!person) return null;
  const links = await db.select().from(personPositions).where(eq(personPositions.personId, id));
  const levels = await db.select().from(personPositionShowTypes).where(eq(personPositionShowTypes.personId, id));
  const [photo] = await db.select({ updatedAt: personPhotos.updatedAt }).from(personPhotos).where(eq(personPhotos.personId, id));
  const off = await db.select().from(unavailability).where(eq(unavailability.personId, id)).orderBy(asc(unavailability.day));
  const certs = await certUntilFor(id);
  return {
    ...person,
    certUntil: certs(id),
    positionIds: links.map((l) => l.positionId),
    positionRates: links.map((l) => ({
      positionId: l.positionId,
      hourlyRateCents: l.hourlyRateCents,
      vbRateCents: l.vbRateCents,
      linearRateCents: l.linearRateCents,
      footballRateCents: l.footballRateCents,
      wepAvRateCents: l.wepAvRateCents,
      extraRates: l.extraRates,
    })),
    ...levelsOf(levels),
    photoVersion: photo?.updatedAt ?? null,
    unavailable: off,
  };
}

type UsualPosition = { positionId: number; positionName: string; count: number; someGames: boolean };
export type ShowTypeWithPositions = ShowType & {
  positions: UsualPosition[];
  /** Sports with their own positions (Jake, 2026-10-29), e.g. videoboard for volleyball vs. baseball. */
  sports: { id: number; name: string; positions: UsualPosition[] }[];
};

/** Show types with the positions each one normally needs, in position order. */
export async function listShowTypesWithPositions(): Promise<ShowTypeWithPositions[]> {
  const db = await getDb();
  const types = await listShowTypes();
  const rows = await db
    .select({
      showTypeId: showTypePositions.showTypeId,
      positionId: showTypePositions.positionId,
      positionName: positions.name,
      count: showTypePositions.count,
      someGames: positions.someGames,
    })
    .from(showTypePositions)
    .innerJoin(positions, eq(positions.id, showTypePositions.positionId))
    .where(await inDepartment(positions.departmentId))
    .orderBy(...positionOrder);
  const [sports, sportRows] = await Promise.all([
    db.select().from(showTypeSports).orderBy(asc(showTypeSports.name)),
    db
      .select({
        sportId: showTypeSportPositions.sportId,
        positionId: showTypeSportPositions.positionId,
        positionName: positions.name,
        count: showTypeSportPositions.count,
        someGames: positions.someGames,
      })
      .from(showTypeSportPositions)
      .innerJoin(positions, eq(positions.id, showTypeSportPositions.positionId))
      .orderBy(...positionOrder),
  ]);
  return types.map((t) => ({
    ...t,
    positions: rows
      .filter((r) => r.showTypeId === t.id)
      .map((r) => ({ positionId: r.positionId, positionName: r.positionName, count: r.count, someGames: r.someGames })),
    sports: sports
      .filter((x) => x.showTypeId === t.id)
      .map((x) => ({
        id: x.id,
        name: x.name,
        positions: sportRows
          .filter((r) => r.sportId === x.id)
          .map((r) => ({ positionId: r.positionId, positionName: r.positionName, count: r.count, someGames: r.someGames })),
      })),
  }));
}

async function shiftsFor(eventIds: number[]): Promise<ShiftRow[]> {
  if (eventIds.length === 0) return [];
  const db = await getDb();
  return db
    .select({
      id: shifts.id,
      eventId: shifts.eventId,
      positionId: shifts.positionId,
      positionName: positions.name,
      personId: shifts.personId,
      personName: people.name,
      status: shifts.status,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      seenAt: shifts.seenAt,
      publishedAt: shifts.publishedAt,
      pickup: shifts.pickup,
      releasedById: shifts.releasedById,
      releasedAt: shifts.releasedAt,
      releaseNote: shifts.releaseNote,
      releasedTo: shifts.releasedTo,
    })
    .from(shifts)
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(people, eq(people.id, shifts.personId))
    .where(inArray(shifts.eventId, eventIds))
    .orderBy(...positionOrder, asc(shifts.id));
}

/**
 * Events whose call time falls on or after `fromDay` and before `toDay`
 * (YYYY-MM-DD), optionally only one show type.
 */
export async function listEvents(fromDay: string, toDay: string, showTypeId?: number): Promise<EventWithShifts[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(events)
    .where(
      and(
        await inDepartment(events.departmentId),
        gte(events.callTime, `${fromDay} 00:00:00`),
        lt(events.callTime, `${toDay} 00:00:00`),
        showTypeId ? eq(events.showTypeId, showTypeId) : undefined,
      ),
    )
    .orderBy(asc(events.callTime), asc(events.id));
  const all = await shiftsFor(rows.map((e) => e.id));
  return rows.map((e) => ({ ...e, shifts: all.filter((s) => s.eventId === e.id) }));
}

/**
 * One event with its shifts, only when it's in this request's department. `anyDepartment` is for
 * someone's own shifts (personal pages cover all of their departments).
 */
export async function getEvent(id: number, opts: { anyDepartment?: boolean } = {}): Promise<EventWithShifts | null> {
  const db = await getDb();
  const [event] = await db
    .select()
    .from(events)
    .where(and(eq(events.id, id), opts.anyDepartment ? undefined : await inDepartment(events.departmentId)));
  if (!event) return null;
  return { ...event, shifts: await shiftsFor([id]) };
}

/** Several events by id, with their shifts, in date order (Event Coverage's download). */
export async function getEvents(ids: number[], opts: { anyDepartment?: boolean } = {}): Promise<EventWithShifts[]> {
  if (!ids.length) return [];
  const db = await getDb();
  const rows = await db
    .select()
    .from(events)
    .where(and(inArray(events.id, ids), opts.anyDepartment ? undefined : await inDepartment(events.departmentId)))
    .orderBy(asc(events.callTime), asc(events.id));
  const all = await shiftsFor(rows.map((e) => e.id));
  return rows.map((e) => ({ ...e, shifts: all.filter((s) => s.eventId === e.id) }));
}

/** Every crew of the game an event belongs to, in the order they were added (just the event itself for a single crew). */
export async function getEventGroup(event: EventWithShifts): Promise<EventWithShifts[]> {
  if (!event.groupId) return [event];
  const db = await getDb();
  // A game's crews are always in one department.
  const rows = await db
    .select()
    .from(events)
    .where(and(eq(events.groupId, event.groupId), eq(events.departmentId, event.departmentId)))
    .orderBy(asc(events.id));
  const all = await shiftsFor(rows.map((e) => e.id));
  return rows.map((e) => ({ ...e, shifts: all.filter((s) => s.eventId === e.id) }));
}

export type Eligible = Pick<PersonWithPositions, "id" | "name" | "firstName" | "lastName" | "type" | "photoVersion">;

/**
 * For each position on an event, the people a scheduler may put on it:
 * active and approved, qualified for the position, approved for the event's
 * show type, not marked unavailable that day, and not already working another
 * shift that overlaps this event's time. People already on this position
 * count as eligible so they can stay selected.
 */
export async function eligibleByPosition(event: EventWithShifts): Promise<Record<number, Eligible[]>> {
  const db = await getDb();
  const roster = await listPeople();
  const off = await db
    .select()
    .from(unavailability)
    .where(eq(unavailability.day, dayKey(event.callTime)));
  const offIds = new Set(off.map((o) => o.personId));

  const windowStart = event.shifts.reduce((m, s) => (s.startsAt < m ? s.startsAt : m), event.callTime);
  const windowEnd = event.shifts.reduce((m, s) => (s.endsAt > m ? s.endsAt : m), event.endsAt);
  for (const id of await blockedDuring(windowStart, windowEnd)) offIds.add(id);
  const busy = await db
    .select({ personId: shifts.personId, eventId: shifts.eventId, positionId: shifts.positionId })
    .from(shifts)
    .where(and(lt(shifts.startsAt, windowEnd), gt(shifts.endsAt, windowStart), inArray(shifts.status, ["offered", "confirmed"])));

  const result: Record<number, Eligible[]> = {};
  for (const positionId of new Set(event.shifts.map((s) => s.positionId))) {
    const onThisPosition = new Set(event.shifts.filter((s) => s.positionId === positionId).map((s) => s.personId));
    result[positionId] = roster
      .filter((p) => {
        if (onThisPosition.has(p.id)) return true;
        const free = !offIds.has(p.id) && !busy.some((b) => b.personId === p.id);
        return worksAt(p, positionId, event.showTypeId, dayKey(event.callTime)) && free;
      })
      .map(({ id, name, firstName, lastName, type, photoVersion }) => ({ id, name, firstName, lastName, type, photoVersion }));
  }
  return result;
}

export type LateEligible = Eligible & { freeAt: string };

// How long after call time the picker looks for people who can come late (Jake, 2026-10-14):
// rules().comeLate, 60 minutes unless Admin settings › Scheduling says otherwise (2026-11-01).
const LATE_STEP = 15;

/**
 * For each position on an event, people who aren't free at call time but are
 * within an hour after it (a class that ends at 3:50 for a 3:00 call, Jake,
 * 2026-10-14), with the earliest quarter hour they're free (`freeAt`). Same
 * rules as eligibleByPosition otherwise: qualified, approved for the show type,
 * not off all day, and free from `freeAt` to the end.
 */
export async function lateByPosition(event: EventWithShifts): Promise<Record<number, LateEligible[]>> {
  const db = await getDb();
  const roster = await listPeople();
  const off = await db
    .select({ personId: unavailability.personId })
    .from(unavailability)
    .where(eq(unavailability.day, dayKey(event.callTime)));
  const offAllDay = new Set(off.map((o) => o.personId));

  const windowStart = event.shifts.reduce((m, s) => (s.startsAt < m ? s.startsAt : m), event.callTime);
  const windowEnd = event.shifts.reduce((m, s) => (s.endsAt > m ? s.endsAt : m), event.endsAt);
  const busy = await db
    .select({ personId: shifts.personId, endsAt: shifts.endsAt })
    .from(shifts)
    .where(and(lt(shifts.startsAt, windowEnd), gt(shifts.endsAt, windowStart), inArray(shifts.status, ["offered", "confirmed"])));
  const blockedAtCall = await blockedDuring(windowStart, windowEnd);
  const lateAtCall = new Set([...blockedAtCall, ...busy.flatMap((b) => (b.personId ? [b.personId] : []))]);

  // The first quarter hour after call time from which each of them is free to the end.
  const freeAt = new Map<number, string>();
  for (let m = LATE_STEP; m <= rules().comeLate; m += LATE_STEP) {
    const at = addMinutes(windowStart, m);
    if (at >= windowEnd) break;
    const blocked = await blockedDuring(at, windowEnd);
    for (const id of lateAtCall) {
      if (freeAt.has(id) || blocked.has(id) || busy.some((b) => b.personId === id && b.endsAt > at)) continue;
      freeAt.set(id, at);
    }
  }

  const result: Record<number, LateEligible[]> = {};
  for (const positionId of new Set(event.shifts.map((s) => s.positionId))) {
    const onThisPosition = new Set(event.shifts.filter((s) => s.positionId === positionId).map((s) => s.personId));
    result[positionId] = roster
      .filter(
        (p) =>
          freeAt.has(p.id) && !offAllDay.has(p.id) && !onThisPosition.has(p.id) && worksAt(p, positionId, event.showTypeId, dayKey(event.callTime)),
      )
      .map(({ id, name, firstName, lastName, type, photoVersion }) => ({
        id,
        name,
        firstName,
        lastName,
        type,
        photoVersion,
        freeAt: freeAt.get(id)!,
      }))
      .sort((a, b) => a.freeAt.localeCompare(b.freeAt) || a.lastName.localeCompare(b.lastName));
  }
  return result;
}

export type OnShowEligible = Eligible & { onPosition: string; shiftId: number };

/**
 * For each position on an event, people already working another position on
 * the same game (either crew) who are qualified for this one (Jake,
 * 2026-10-14). Adding one moves them off their other spot.
 */
export async function onShowByPosition(event: EventWithShifts): Promise<Record<number, OnShowEligible[]>> {
  const roster = await listPeople();
  const working = (await getEventGroup(event)).flatMap((e) => e.shifts.filter((s) => s.personId));
  const result: Record<number, OnShowEligible[]> = {};
  for (const positionId of new Set(event.shifts.map((s) => s.positionId))) {
    const onThisPosition = new Set(event.shifts.filter((s) => s.positionId === positionId).map((s) => s.personId));
    result[positionId] = working
      .filter((s) => !onThisPosition.has(s.personId))
      .flatMap((s) => {
        const p = roster.find((x) => x.id === s.personId);
        if (!p || !worksAt(p, positionId, event.showTypeId, dayKey(event.callTime))) return [];
        const { id, name, firstName, lastName, type, photoVersion } = p;
        return [{ id, name, firstName, lastName, type, photoVersion, onPosition: s.positionName, shiftId: s.id }];
      })
      .filter((p, i, all) => all.findIndex((x) => x.id === p.id) === i)
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  }
  return result;
}

export async function upcomingShiftsFor(personId: number, fromDay: string, opts: { publishedOnly?: boolean } = {}) {
  const db = await getDb();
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
      seenAt: shifts.seenAt,
      showTypeId: events.showTypeId,
      venue: events.venue,
      notes: events.notes,
      publishedAt: shifts.publishedAt,
      releasedAt: shifts.releasedAt,
      // When the game goes on air, for its weather (Jake, 2026-10-14).
      gameStartsAt: events.startsAt,
      // For its Matchup Preview (Jake, 2026-10-26).
      sport: events.sport,
      showTypeName: showTypes.name,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(
      and(eq(shifts.personId, personId), gte(shifts.startsAt, `${fromDay} 00:00:00`), opts.publishedOnly ? isNotNull(shifts.publishedAt) : undefined),
    )
    .orderBy(asc(shifts.startsAt));
}

export type HoursRow = {
  personId: number;
  name: string;
  type: Person["type"];
  employeeTypeId: Person["employeeTypeId"];
  shifts: number;
  hours: number;
};

/** Confirmed hours per person for shifts starting in [fromDay, toDay). */
export async function hoursReport(fromDay: string, toDay: string, showTypeId?: number | null) {
  const db = await getDb();
  const rows = await db
    .select({
      personId: people.id,
      name: people.name,
      type: people.type,
      employeeTypeId: people.employeeTypeId,
      title: events.title,
      positionName: positions.name,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
    })
    .from(shifts)
    .innerJoin(people, eq(people.id, shifts.personId))
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      and(
        eq(shifts.status, "confirmed"),
        gte(shifts.startsAt, `${fromDay} 00:00:00`),
        lt(shifts.startsAt, `${toDay} 00:00:00`),
        // One show type only, for Shifts by Graduation (Jake, 2026-10-30).
        showTypeId ? eq(events.showTypeId, showTypeId) : undefined,
        await inDepartment(events.departmentId),
      ),
    )
    .orderBy(asc(people.name), asc(shifts.startsAt));

  const totals = new Map<number, HoursRow>();
  for (const r of rows) {
    const t = totals.get(r.personId) ?? { personId: r.personId, name: r.name, type: r.type, employeeTypeId: r.employeeTypeId, shifts: 0, hours: 0 };
    t.shifts += 1;
    t.hours += hoursBetween(r.startsAt, r.endsAt);
    totals.set(r.personId, t);
  }
  return { detail: rows, totals: [...totals.values()] };
}

/**
 * One person's shifts worked from `fromDay` up to (not including) `toDay`:
 * confirmed shifts that have ended by `now`, oldest first. For the employee
 * download on My profile (Jake, 2026-10-14).
 */
export async function shiftsWorked(personId: number, fromDay: string, toDay: string, now: string) {
  const db = await getDb();
  return db
    .select({
      title: events.title,
      showType: showTypes.name,
      positionName: positions.name,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(
      and(
        eq(shifts.personId, personId),
        eq(shifts.status, "confirmed"),
        gte(shifts.startsAt, `${fromDay} 00:00:00`),
        lt(shifts.startsAt, `${toDay} 00:00:00`),
        lt(shifts.endsAt, now),
      ),
    )
    .orderBy(asc(shifts.startsAt));
}

export function coverage(event: EventWithShifts) {
  const total = event.shifts.length;
  const confirmed = event.shifts.filter((s) => s.status === "confirmed").length;
  const offered = event.shifts.filter((s) => s.status === "offered").length;
  const open = event.shifts.filter((s) => s.status === "open" || s.status === "declined").length;
  return { total, confirmed, offered, open };
}

/** Everyone on an offered or confirmed shift that starts on `day`, by call time. */
export async function workingOn(day: string) {
  const db = await getDb();
  return (
    db
      .select({
        shiftId: shifts.id,
        personId: people.id,
        name: people.name,
        eventId: events.id,
        title: events.title,
        showTypeId: events.showTypeId,
        positionId: positions.id,
        positionName: positions.name,
        status: shifts.status,
        startsAt: shifts.startsAt,
        endsAt: shifts.endsAt,
      })
      .from(shifts)
      .innerJoin(people, eq(people.id, shifts.personId))
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(positions, eq(positions.id, shifts.positionId))
      .where(
        and(
          gte(shifts.startsAt, `${day} 00:00:00`),
          lt(shifts.startsAt, `${addDays(day, 1)} 00:00:00`),
          inArray(shifts.status, ["offered", "confirmed"]),
          await inDepartment(events.departmentId),
        ),
      )
      // By position in the Schedule's order, then by start time (Jake, 2026-10-15).
      .orderBy(...positionOrder, asc(shifts.startsAt), asc(people.name))
  );
}

/** Active people whose birthday falls within `days` days from `fromDay`, soonest first. */
export async function birthdaysWithin(fromDay: string, days: number) {
  const roster = await listPeople();
  const window = Array.from({ length: days }, (_, i) => addDays(fromDay, i));
  return roster
    .filter((p) => p.birthday)
    .map((p) => ({
      id: p.id,
      name: p.name,
      firstName: p.firstName,
      lastName: p.lastName,
      photoVersion: p.photoVersion,
      birthday: p.birthday!,
      on: window.find((d) => d.slice(5) === p.birthday!.slice(5)),
    }))
    .filter((p): p is typeof p & { on: string } => !!p.on)
    .sort((a, b) => a.on.localeCompare(b.on));
}

/**
 * Active people reaching a whole year in the department within `days` days
 * from `fromDay`, soonest first. First-day "anniversaries" (year 0) are left out.
 */
export async function anniversariesWithin(fromDay: string, days: number) {
  const roster = await listPeople();
  const window = Array.from({ length: days }, (_, i) => addDays(fromDay, i));
  return roster
    .map((p) => {
      const on = window.find((d) => d.slice(5) === p.joinedOn.slice(5));
      const years = on ? Number(on.slice(0, 4)) - Number(p.joinedOn.slice(0, 4)) : 0;
      return { id: p.id, name: p.name, firstName: p.firstName, lastName: p.lastName, photoVersion: p.photoVersion, on, years };
    })
    .filter((p): p is typeof p & { on: string } => !!p.on && p.years > 0)
    .sort((a, b) => a.on.localeCompare(b.on));
}

/** Open shifts a scheduler posted for crew to pick up (Open shifts in the crew picker) and nobody has taken yet. Unfilled spots don't count. */
export async function openShiftsSoon(fromDay: string, days: number) {
  const list = await listEvents(fromDay, addDays(fromDay, days));
  return list.map((e) => ({ event: e, open: e.shifts.filter((s) => s.pickup && !s.personId) })).filter((x) => x.open.length > 0);
}

export async function getPhoto(personId: number) {
  const db = await getDb();
  const [photo] = await db.select().from(personPhotos).where(eq(personPhotos.personId, personId));
  return photo ?? null;
}

/** Confirmed shifts and hours a person has worked since they joined, up to `beforeDay`. */
export async function hoursWorked(personId: number, beforeDay: string) {
  const db = await getDb();
  const rows = await db
    .select({ startsAt: shifts.startsAt, endsAt: shifts.endsAt })
    .from(shifts)
    .where(and(eq(shifts.personId, personId), eq(shifts.status, "confirmed"), lt(shifts.startsAt, `${beforeDay} 00:00:00`)));
  return { shifts: rows.length, hours: rows.reduce((n, r) => n + hoursBetween(r.startsAt, r.endsAt), 0) };
}

/** Shared documents, newest first, without their contents. */
export async function listDocuments() {
  const db = await getDb();
  return db
    .select({
      id: documents.id,
      title: documents.title,
      fileName: documents.fileName,
      contentType: documents.contentType,
      size: documents.size,
      uploadedAt: documents.uploadedAt,
    })
    .from(documents)
    .where(await inDepartment(documents.departmentId))
    .orderBy(desc(documents.uploadedAt));
}

export async function getDocument(id: number) {
  const db = await getDb();
  const [doc] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.id, id), await inDepartment(documents.departmentId)));
  return doc ?? null;
}

/**
 * When people are unavailable in [fromDay, toDay), keyed "personId:day". Each
 * entry is a time window like "8a–4:30p", or "" for the whole day (marked
 * days, approved leave, and all-day availability slots).
 */
export async function unavailableBetween(fromDay: string, toDay: string): Promise<Map<string, string[]>> {
  const db = await getDb();
  const rows = await db
    .select({ personId: unavailability.personId, day: unavailability.day })
    .from(unavailability)
    .where(and(gte(unavailability.day, fromDay), lt(unavailability.day, toDay)));
  const out = new Map<string, string[]>();
  const add = (key: string, label: string) => out.set(key, [...(out.get(key) ?? []), label]);
  for (const r of rows) add(`${r.personId}:${r.day}`, "");
  for (const slot of await slotsBetween(fromDay, toDay)) {
    for (let d = fromDay; d < toDay; d = addDays(d, 1)) {
      if (!occursOn(slot, d)) continue;
      add(
        `${slot.personId}:${d}`,
        slot.startTime && slot.endTime ? `${formatTime(`${d} ${slot.startTime}:00`)}–${formatTime(`${d} ${slot.endTime}:00`)}` : "",
      );
    }
  }
  return out;
}

/** Availability slots that could fall in [fromDay, toDay), optionally for one person. */
export async function slotsBetween(fromDay: string, toDay: string, personId?: number) {
  const db = await getDb();
  return db
    .select()
    .from(availabilitySlots)
    .where(
      and(
        lt(availabilitySlots.startDay, toDay),
        or(isNull(availabilitySlots.untilDay), gte(availabilitySlots.untilDay, fromDay)),
        personId ? eq(availabilitySlots.personId, personId) : undefined,
      ),
    )
    .orderBy(asc(availabilitySlots.startTime));
}

/** People with an availability slot overlapping [startsAt, endsAt). */
export async function blockedDuring(startsAt: string, endsAt: string, personId?: number): Promise<Set<number>> {
  const slots = await slotsBetween(startsAt.slice(0, 10), addDays(endsAt.slice(0, 10), 1), personId);
  return new Set(slots.filter((s) => blocks(s, startsAt, endsAt)).map((s) => s.personId));
}

/** The person a "My schedule" link belongs to. */
export async function personByScheduleToken(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.scheduleToken, token), eq(people.approved, true)));
  return person ?? null;
}

/** Marks a person's published shifts from fromDay on as seen, keeping the first time they saw each. */
export async function markShiftsSeen(personId: number, fromDay: string, at: string) {
  const db = await getDb();
  await db
    .update(shifts)
    .set({ seenAt: at })
    .where(and(eq(shifts.personId, personId), gte(shifts.startsAt, `${fromDay} 00:00:00`), isNull(shifts.seenAt), isNotNull(shifts.publishedAt)));
}

/** A crew member's latest notifications, newest first. */
export async function notificationsFor(personId: number, limit = 5) {
  const db = await getDb();
  return db.select().from(notifications).where(eq(notifications.personId, personId)).orderBy(desc(notifications.createdAt)).limit(limit);
}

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
  status: "pending" | "approved" | "denied";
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
export async function scheduledHours(fromDay: string, toDay: string): Promise<ScheduledRow[]> {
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
export async function recentShiftsFor(personId: number, beforeDay: string, limit = 10) {
  const db = await getDb();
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
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(and(eq(shifts.personId, personId), lt(shifts.startsAt, `${beforeDay} 00:00:00`)))
    .orderBy(desc(shifts.startsAt))
    .limit(limit);
}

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

/** Everything the clock card needs for one person. */
export async function clockState(personId: number, now: string): Promise<ClockState> {
  const db = await getDb();
  const open = await openPunch(personId);
  const [me] = await db.select({ role: people.role }).from(people).where(eq(people.id, personId));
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
        }
      : null,
    shift: next && opensAt ? { ...next, opensAt, earlyMinutes, canClockIn: opensAt <= now } : null,
    lastOut: last ? { clockIn: last.clockIn, clockOut: last.clockOut!, approved: !!last.approvedAt } : null,
    positions: positionsRows.map(({ id, name }) => ({ id, name })),
    checksLocation: await autoClockOutOn(),
    anytime: me && me.role !== "employee" ? positionsRows.filter((p) => p.hourlyOnly).map(({ id, name }) => ({ id, name })) : [],
  };
}

/** Finished clock-ins not yet approved, with what they were for: the Time Clock tab's count. */
export async function clockOutsWaiting() {
  const db = await getDb();
  return db
    .select({
      id: timePunches.id,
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

/** Scheduled hours (offered or confirmed shifts) per person in the Sunday-to-Saturday week containing `day`. */
export async function weekHours(personIds: number[], day: string): Promise<Map<number, number>> {
  const out = new Map<number, number>(personIds.map((id) => [id, 0]));
  if (!personIds.length) return out;
  const db = await getDb();
  const from = weekStart(day);
  const rows = await db
    .select({ personId: shifts.personId, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
    .from(shifts)
    .where(
      and(
        inArray(shifts.personId, personIds),
        inArray(shifts.status, ["offered", "confirmed"]),
        gte(shifts.startsAt, `${from} 00:00:00`),
        lt(shifts.startsAt, `${addDays(from, 7)} 00:00:00`),
      ),
    );
  for (const r of rows) out.set(r.personId!, (out.get(r.personId!) ?? 0) + hoursBetween(r.startsAt, r.endsAt));
  return out;
}

export type PickupCandidate = Eligible & {
  /** Hours already scheduled that week. */
  weekHours: number;
  limit: number | null;
  /** Hours left under the weekly limit before this shift (null: no limit). */
  hoursLeft: number | null;
};

/** A person's weekly hour limit (their own, else the department default for their type), hours scheduled this week, and what's left. */
export async function hourLimitFor(person: Pick<Person, "id" | "type" | "weeklyHourLimit">, day: string) {
  const [limits, hours] = await Promise.all([weeklyLimits(), weekHours([person.id], day)]);
  const fallback = limits[person.type];
  const limit = personLimit(person, limits);
  const scheduled = hours.get(person.id) ?? 0;
  return { own: person.weeklyHourLimit, fallback, limit, scheduled, left: limit == null ? null : limit - scheduled };
}

type PickupShift = { id: number; eventId: number; positionId: number; startsAt: string; endsAt: string; showTypeId: number | null };

/**
 * Who can pick up a shift someone released (or an open one): active and
 * approved, qualified for the position, approved for the show type, not
 * already on that game, free for the shift's whole window (no unavailable
 * day, availability block, or overlapping shift), and with enough hours left
 * that week for it under their weekly limit.
 */
export async function pickupCandidates(shift: PickupShift): Promise<PickupCandidate[]> {
  const db = await getDb();
  const [roster, limits, onGame, overlapping] = await Promise.all([
    listPeople(),
    weeklyLimits(),
    db
      .select({ personId: shifts.personId })
      .from(shifts)
      .where(and(eq(shifts.eventId, shift.eventId), isNotNull(shifts.personId))),
    db
      .select({ personId: shifts.personId })
      .from(shifts)
      .where(
        and(
          lt(shifts.startsAt, shift.endsAt),
          gt(shifts.endsAt, shift.startsAt),
          inArray(shifts.status, ["offered", "confirmed"]),
          isNotNull(shifts.personId),
        ),
      ),
  ]);
  const days: string[] = [];
  for (let d = dayKey(shift.startsAt); `${d} 00:00:00` < shift.endsAt; d = addDays(d, 1)) days.push(d);
  const off = await db
    .select({ personId: unavailability.personId })
    .from(unavailability)
    .where(inArray(unavailability.day, days.length ? days : [dayKey(shift.startsAt)]));
  const busy = new Set([...onGame, ...overlapping, ...off].map((r) => r.personId));
  for (const id of await blockedDuring(shift.startsAt, shift.endsAt)) busy.add(id);

  const qualified = roster.filter((p) => !busy.has(p.id) && worksAt(p, shift.positionId, shift.showTypeId, dayKey(shift.startsAt)));
  const hours = await weekHours(
    qualified.map((p) => p.id),
    dayKey(shift.startsAt),
  );
  const length = hoursBetween(shift.startsAt, shift.endsAt);
  return qualified
    .map(({ id, name, firstName, lastName, type, photoVersion, weeklyHourLimit, employeeTypeId }) => {
      const limit = personLimit({ type, weeklyHourLimit, employeeTypeId }, limits);
      const worked = hours.get(id) ?? 0;
      return { id, name, firstName, lastName, type, photoVersion, weekHours: worked, limit, hoursLeft: limit == null ? null : limit - worked };
    })
    .filter((c) => c.hoursLeft == null || c.hoursLeft + 1e-9 >= length);
}

/**
 * Shifts this person could pick up, one entry per game and position for open
 * shifts and one per released shift: published, not started, and passing
 * pickupCandidates for them (open shifts use the same rules).
 */
export async function openShiftsFor(personId: number, now: string): Promise<OpenShiftOffer[]> {
  if (!features().pickups) return [];
  const db = await getDb();
  // Open shifts in any of their departments.
  const mine = await myDepartmentIds(personId);
  const [spots, releasedRows, asked] = await Promise.all([
    db
      .select({ id: shifts.id, eventId: shifts.eventId, positionId: shifts.positionId })
      .from(shifts)
      .where(
        and(
          eq(shifts.pickup, true),
          isNull(shifts.personId),
          isNotNull(shifts.publishedAt),
          gt(shifts.startsAt, now),
          inArray(shifts.departmentId, mine.length ? mine : [0]),
        ),
      )
      .orderBy(asc(shifts.startsAt), asc(shifts.id)),
    releasedShifts(now, { departmentIds: mine }),
    db
      .select({ eventId: pickupRequests.eventId, positionId: pickupRequests.positionId, shiftId: pickupRequests.shiftId })
      .from(pickupRequests)
      .where(and(eq(pickupRequests.personId, personId), eq(pickupRequests.status, "pending"))),
  ]);
  const askedOpen = new Set(asked.filter((a) => !a.shiftId).map((a) => `${a.eventId}-${a.positionId}`));
  const askedReleased = new Set(asked.map((a) => a.shiftId));
  const offers: OpenShiftOffer[] = [];
  const seen = new Set<string>();
  for (const spot of spots) {
    const key = `${spot.eventId}-${spot.positionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const event = await getEvent(spot.eventId, { anyDepartment: true });
    if (!event) continue;
    const open = event.shifts.filter((s) => s.positionId === spot.positionId && s.pickup && !s.personId && s.publishedAt);
    if (!open.length) continue;
    const me = (await pickupCandidates({ ...open[0], showTypeId: event.showTypeId })).find((c) => c.id === personId);
    if (!me) continue;
    offers.push({
      shiftId: open[0].id,
      eventId: event.id,
      title: event.title,
      positionId: spot.positionId,
      positionName: open[0].positionName,
      startsAt: open[0].startsAt,
      endsAt: open[0].endsAt,
      venue: event.venue,
      spots: open.length,
      hours: hoursBetween(open[0].startsAt, open[0].endsAt),
      hoursLeft: me.hoursLeft,
      requested: askedOpen.has(key),
    });
  }
  for (const r of releasedRows) {
    if (r.personId === personId || !sentTo(r, personId)) continue;
    const me = (await pickupCandidates(r)).find((c) => c.id === personId);
    if (!me) continue;
    offers.push({
      shiftId: r.id,
      eventId: r.eventId,
      title: r.title,
      positionId: r.positionId,
      positionName: r.positionName,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      venue: r.venue,
      spots: 1,
      hours: hoursBetween(r.startsAt, r.endsAt),
      hoursLeft: me.hoursLeft,
      released: { byName: r.releasedByName, note: r.releaseNote },
      requested: askedReleased.has(r.id),
    });
  }
  return offers.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Whether a released shift was sent to this person (older releases went to everyone eligible). */
export const sentTo = (shift: { releasedTo: number[] | null }, personId: number) => !shift.releasedTo || shift.releasedTo.includes(personId);

/** Published shifts that haven't started, released by the person on them and not picked up yet. */
export async function releasedShifts(now: string, opts: { eventId?: number; shiftId?: number; departmentIds?: number[] } = {}) {
  const db = await getDb();
  // This request's department, or the ones asked for (someone's own departments); one game or shift is looked up anywhere.
  const where = opts.departmentIds
    ? inArray(shifts.departmentId, opts.departmentIds.length ? opts.departmentIds : [0])
    : opts.eventId || opts.shiftId
      ? undefined
      : await inDepartment(shifts.departmentId);
  return db
    .select({
      id: shifts.id,
      eventId: shifts.eventId,
      positionId: shifts.positionId,
      positionName: positions.name,
      personId: shifts.personId,
      releasedByName: people.name,
      releasedByFirst: people.firstName,
      releasedByLast: people.lastName,
      releaseNote: shifts.releaseNote,
      releasedTo: shifts.releasedTo,
      releasedAt: shifts.releasedAt,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      venue: events.venue,
      showTypeId: events.showTypeId,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .innerJoin(people, eq(people.id, shifts.personId))
    .where(
      and(
        isNotNull(shifts.releasedAt),
        eq(shifts.personId, shifts.releasedById),
        isNotNull(shifts.publishedAt),
        gt(shifts.startsAt, now),
        opts.eventId ? eq(shifts.eventId, opts.eventId) : undefined,
        opts.shiftId ? eq(shifts.id, opts.shiftId) : undefined,
        where,
      ),
    )
    .orderBy(asc(shifts.startsAt), asc(shifts.id));
}

type Who = { id: number; firstName: string; lastName: string; photoVersion: string | null };

/** What the administrator's dashboard header buttons show (Jake, 2026-10-15). */
export type AdminRequests = {
  /** Released shifts nobody has been approved for yet, each with the coworkers asking to pick it up. */
  releases: {
    shiftId: number;
    eventId: number;
    title: string;
    positionName: string;
    startsAt: string;
    endsAt: string;
    releasedAt: string;
    note: string | null;
    by: Who;
    /** hoursLeft: what the requester has left that week under their limit (null: no limit; undefined: can't take it now). */
    requests: { id: number; person: Who; createdAt: string; hoursLeft?: number | null }[];
  }[];
  /** Employees asking to work an open shift. */
  open: {
    id: number;
    person: Who;
    eventId: number;
    title: string;
    positionName: string;
    startsAt: string;
    endsAt: string;
    spots: number;
    createdAt: string;
  }[];
  /** Leave waiting for a decision, with how many shifts the person is on during it. */
  leave: { id: number; person: Who; startDay: string; endDay: string; notes: string | null; createdAt: string; shifts: LeaveRow["conflicts"] }[];
  /** Shift swaps both employees agreed to, waiting for an administrator (Jake, 2026-10-20). */
  swaps: { id: number; note: string | null; createdAt: string; requester: Who; partner: Who; from: SwapSide; to: SwapSide }[];
};
type SwapSide = { eventId: number; title: string; positionName: string; startsAt: string; endsAt: string };

export async function adminRequests(now: string): Promise<AdminRequests> {
  const db = await getDb();
  // Loaded here rather than imported at the top: src/lib/swaps.ts uses this file.
  const { openSwaps } = await import("@/lib/swaps");
  const [released, asks, leave, photos, openSpots, swaps] = await Promise.all([
    releasedShifts(now),
    db
      .select({
        id: pickupRequests.id,
        shiftId: pickupRequests.shiftId,
        eventId: pickupRequests.eventId,
        positionId: pickupRequests.positionId,
        createdAt: pickupRequests.createdAt,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
      })
      .from(pickupRequests)
      .innerJoin(people, eq(people.id, pickupRequests.personId))
      .innerJoin(events, eq(events.id, pickupRequests.eventId))
      .where(and(eq(pickupRequests.status, "pending"), await inDepartment(events.departmentId)))
      .orderBy(asc(pickupRequests.createdAt)),
    listLeave({ status: "pending" }),
    db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos),
    db
      .select({
        eventId: shifts.eventId,
        positionId: shifts.positionId,
        positionName: positions.name,
        title: events.title,
        startsAt: shifts.startsAt,
        endsAt: shifts.endsAt,
      })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(positions, eq(positions.id, shifts.positionId))
      .where(
        and(
          eq(shifts.pickup, true),
          isNull(shifts.personId),
          isNotNull(shifts.publishedAt),
          gt(shifts.startsAt, now),
          await inDepartment(events.departmentId),
        ),
      )
      .orderBy(asc(shifts.startsAt), asc(shifts.id)),
    openSwaps({ status: "accepted" }),
  ]);
  const photo = new Map(photos.map((p) => [p.personId, p.updatedAt]));
  const who = (id: number, firstName: string, lastName: string): Who => ({ id, firstName, lastName, photoVersion: photo.get(id) ?? null });
  const asker = (a: (typeof asks)[number]) => ({ id: a.id, person: who(a.personId, a.firstName, a.lastName), createdAt: a.createdAt });
  const spots = new Map<string, { first: (typeof openSpots)[number]; count: number }>();
  for (const s of openSpots) {
    const key = `${s.eventId}-${s.positionId}`;
    const seen = spots.get(key);
    if (seen) seen.count++;
    else spots.set(key, { first: s, count: 1 });
  }
  // Hours left for each person asking, for the administrator approving (Jake, 2026-10-15).
  const leftOf = new Map<number, Map<number, number | null>>();
  for (const r of released)
    if (asks.some((a) => a.shiftId === r.id)) leftOf.set(r.id, new Map((await pickupCandidates(r)).map((c) => [c.id, c.hoursLeft])));
  return {
    releases: released.map((r) => ({
      shiftId: r.id,
      eventId: r.eventId,
      title: r.title,
      positionName: r.positionName,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      releasedAt: r.releasedAt!,
      note: r.releaseNote,
      by: who(r.personId!, r.releasedByFirst, r.releasedByLast),
      requests: asks.filter((a) => a.shiftId === r.id).map((a) => ({ ...asker(a), hoursLeft: leftOf.get(r.id)?.get(a.personId) })),
    })),
    // Only requests whose open spot is still open; ones for filled or past shifts drop off.
    open: asks.flatMap((a) => {
      const spot = !a.shiftId && spots.get(`${a.eventId}-${a.positionId}`);
      if (!spot) return [];
      const { title, positionName, startsAt, endsAt } = spot.first;
      return [{ ...asker(a), eventId: a.eventId, title, positionName, startsAt, endsAt, spots: spot.count }];
    }),
    leave: leave.map((l) => ({
      id: l.id,
      person: { id: l.personId, firstName: l.firstName, lastName: l.lastName, photoVersion: l.photoVersion },
      startDay: l.startDay,
      endDay: l.endDay,
      notes: l.notes,
      createdAt: l.createdAt,
      shifts: l.conflicts,
    })),
    swaps: swaps
      .filter((s) => s.from.startsAt > now && s.to.startsAt > now)
      .map((s) => {
        const side = ({ eventId, title, positionName, startsAt, endsAt }: SwapSide) => ({ eventId, title, positionName, startsAt, endsAt });
        return {
          id: s.id,
          note: s.note,
          createdAt: s.createdAt,
          requester: who(s.requester.id, s.requester.firstName, s.requester.lastName),
          partner: who(s.partner.id, s.partner.firstName, s.partner.lastName),
          from: side(s.from),
          to: side(s.to),
        };
      }),
  };
}

export type LateAvailabilityRow = {
  personId: number;
  firstName: string;
  lastName: string;
  type: Person["type"];
  employeeTypeId: Person["employeeTypeId"];
  photoVersion: string | null;
  /** When they first put in availability after the due date. */
  first: string;
  entries: {
    id: number;
    startDay: string;
    startTime: string | null;
    endTime: string | null;
    repeatDays: string;
    untilDay: string | null;
    notes: string | null;
    /** Added after the due date, or added before it and changed after. */
    kind: "added" | "changed";
    at: string;
  }[];
};

/**
 * Employees who added or changed availability after the due date (the whole
 * day counts as on time), for the Late Availability report (Jake, 2026-10-15).
 * With `month` ("YYYY-MM"), only availability that falls in that month counts,
 * since each month has its own due date. Time the app blocks off itself when
 * someone's released shift is picked up isn't counted.
 */
export async function lateAvailability(due: string, month?: string): Promise<LateAvailabilityRow[]> {
  const db = await getDb();
  const after = `${addDays(due, 1)} 00:00:00`;
  const rows = await db
    .select({
      slot: availabilitySlots,
      firstName: people.firstName,
      lastName: people.lastName,
      type: people.type,
      employeeTypeId: people.employeeTypeId,
      photoVersion: personPhotos.updatedAt,
    })
    .from(availabilitySlots)
    .innerJoin(people, eq(people.id, availabilitySlots.personId))
    .leftJoin(personPhotos, eq(personPhotos.personId, people.id))
    .where(
      and(
        or(gte(availabilitySlots.createdAt, after), gte(availabilitySlots.updatedAt, after)),
        or(isNotNull(availabilitySlots.updatedAt), isNull(availabilitySlots.notes), sql`${availabilitySlots.notes} not like 'Released shift:%'`),
        await peopleInDepartment(availabilitySlots.personId),
      ),
    );
  const byPerson = new Map<number, LateAvailabilityRow>();
  const first = month && `${month}-01`;
  const last = month && addDays(`${addMonthsTo(month, 1)}-01`, -1);
  // A slot covers its start day, or with repeat days from its start to its end date (or on and on).
  const inMonth = (s: typeof availabilitySlots.$inferSelect) =>
    !first || !last || (s.startDay <= last && (s.repeatDays ? (s.untilDay ?? "9999-12-31") : s.startDay) >= first);
  for (const { slot, ...p } of rows) {
    if (!inMonth(slot)) continue;
    const kind = slot.createdAt >= after ? "added" : "changed";
    const at = kind === "added" ? slot.createdAt : slot.updatedAt!;
    const row = byPerson.get(slot.personId) ?? { personId: slot.personId, ...p, first: at, entries: [] };
    if (at < row.first) row.first = at;
    const { id, startDay, startTime, endTime, repeatDays, untilDay, notes } = slot;
    row.entries.push({ id, startDay, startTime, endTime, repeatDays, untilDay, notes, kind, at });
    byPerson.set(slot.personId, row);
  }
  for (const row of byPerson.values()) row.entries.sort((a, b) => a.at.localeCompare(b.at));
  return [...byPerson.values()].sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
}

/** "2026-12" for addMonthsTo("2026-11", 1). */
function addMonthsTo(month: string, n: number) {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

export type ReleaseHistoryRow = {
  personId: number;
  firstName: string;
  lastName: string;
  type: Person["type"];
  employeeTypeId: Person["employeeTypeId"];
  photoVersion: string | null;
  pickedUp: number;
  takenBack: number;
  releases: {
    id: number;
    eventId: number | null;
    label: string;
    note: string | null;
    releasedAt: string;
    /** "released" while it's still up for pickup; "lapsed" when it ended some other way (crew changed, or it started). */
    outcome: "released" | "picked_up" | "taken_back" | "lapsed";
    pickedUpBy: string | null;
  }[];
};

/**
 * How many times each employee released a shift, newest first, with their
 * reason and how each ended, for the Released Shifts report (Jake,
 * 2026-10-15). From and To (days) are optional.
 */
export async function releaseHistory(fromDay?: string, toDay?: string): Promise<ReleaseHistoryRow[]> {
  const db = await getDb();
  const picker = alias(people, "picker");
  const rows = await db
    .select({
      r: shiftReleases,
      firstName: people.firstName,
      lastName: people.lastName,
      type: people.type,
      employeeTypeId: people.employeeTypeId,
      photoVersion: personPhotos.updatedAt,
      pickerFirst: picker.firstName,
      pickerLast: picker.lastName,
      stillReleased: sql<boolean>`${shifts.releasedAt} is not null and ${shifts.personId} = ${shiftReleases.personId}`,
    })
    .from(shiftReleases)
    .innerJoin(people, eq(people.id, shiftReleases.personId))
    .leftJoin(personPhotos, eq(personPhotos.personId, people.id))
    .leftJoin(picker, eq(picker.id, shiftReleases.pickedUpById))
    .leftJoin(shifts, eq(shifts.id, shiftReleases.shiftId))
    .where(
      and(
        fromDay ? gte(shiftReleases.releasedAt, `${fromDay} 00:00:00`) : undefined,
        toDay ? lt(shiftReleases.releasedAt, `${addDays(toDay, 1)} 00:00:00`) : undefined,
        await peopleInDepartment(shiftReleases.personId),
      ),
    )
    .orderBy(desc(shiftReleases.releasedAt));
  const byPerson = new Map<number, ReleaseHistoryRow>();
  for (const { r, pickerFirst, pickerLast, stillReleased, ...p } of rows) {
    const row = byPerson.get(r.personId) ?? { personId: r.personId, ...p, pickedUp: 0, takenBack: 0, releases: [] };
    const outcome = r.outcome === "picked_up" || r.outcome === "taken_back" ? r.outcome : stillReleased ? "released" : "lapsed";
    if (outcome === "picked_up") row.pickedUp++;
    if (outcome === "taken_back") row.takenBack++;
    row.releases.push({
      id: r.id,
      eventId: r.eventId,
      label: r.label,
      note: r.note,
      releasedAt: r.releasedAt,
      outcome,
      pickedUpBy: pickerFirst ? `${pickerFirst} ${pickerLast}` : null,
    });
    byPerson.set(r.personId, row);
  }
  return [...byPerson.values()].sort(
    (a, b) => b.releases.length - a.releases.length || a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName),
  );
}
