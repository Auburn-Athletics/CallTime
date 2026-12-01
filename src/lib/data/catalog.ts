import "server-only";
import { inDepartment, peopleInDepartment } from "@/lib/department";
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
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
  personCertifications,
  positionCertifications,
  type Event,
  type Person,
  type Position,
  type ShiftStatus,
  type ShowType,
} from "@/db/schema";
import { type CertUntil } from "@/lib/people";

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
  /** Marked by an administrator after the shift started (Jake, 2026-11-13). */
  attendance: "no_show" | "excused" | null;
  attendanceNote: string | null;
  /** Running Late (Jake, 2026-11-17): minutes late the person said they'd be, and when they said it. */
  runningLateMinutes: number | null;
  runningLateAt: string | null;
};

export type EventWithShifts = Event & { shifts: ShiftRow[] };

/**
 * A game crew has been shown to at least some of the crew (Nov 30 list, Jake). Until a shift of it is published, the game is a
 * draft: it stays off Game Day Weather, the Week Ahead and anything else employees see.
 */
export const isPublishedGame = (e: Pick<EventWithShifts, "shifts">) => e.shifts.some((s) => !!s.publishedAt);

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
export const eicField = sql`lower(regexp_replace(${positions.name}, '[^a-zA-Z0-9]', '', 'g')) like 'eicfield%'`;
export const positionOrder = [sql`case when ${eicField} then 'e2' else lower(${positions.name}) end`, sql`case when ${eicField} then 0 else 1 end`];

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
  // Every lookup at once, then grouped by person once (Dec 1 list, Jake: Availability and Schedule were slow). Each
  // person used to be matched against the whole links, levels and photos lists, one person at a time.
  const [rows, links, levels, photos, certs] = await Promise.all([
    db
      .select()
      .from(people)
      .where(
        and(
          // Staff of the department this request works in (departments, phase 2).
          await peopleInDepartment(people.id),
          opts.pendingOnly ? eq(people.approved, false) : and(eq(people.approved, true), opts.includeInactive ? undefined : eq(people.active, true)),
        ),
      )
      .orderBy(asc(people.lastName), asc(people.firstName)),
    db.select().from(personPositions),
    db.select().from(personPositionShowTypes),
    db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos),
    certUntilFor(),
  ]);
  const group = <T extends { personId: number }>(list: T[]) => {
    const by = new Map<number, T[]>();
    for (const r of list) by.set(r.personId, [...(by.get(r.personId) ?? []), r]);
    return by;
  };
  const linksBy = group(links);
  const levelsBy = group(levels);
  const photoBy = new Map(photos.map((ph) => [ph.personId, ph.updatedAt]));
  return rows.map((p) => ({
    ...p,
    certUntil: certs(p.id),
    photoVersion: photoBy.get(p.id) ?? null,
    positionIds: (linksBy.get(p.id) ?? []).map((l) => l.positionId),
    ...levelsOf(levelsBy.get(p.id) ?? []),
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
export function levelsOf(rows: { positionId: number; showTypeId: number }[]) {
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
  const [links, levels, [photo], off, certs] = await Promise.all([
    db.select().from(personPositions).where(eq(personPositions.personId, id)),
    db.select().from(personPositionShowTypes).where(eq(personPositionShowTypes.personId, id)),
    db.select({ updatedAt: personPhotos.updatedAt }).from(personPhotos).where(eq(personPhotos.personId, id)),
    db.select().from(unavailability).where(eq(unavailability.personId, id)).orderBy(asc(unavailability.day)),
    certUntilFor(id),
  ]);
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

export type UsualPosition = { positionId: number; positionName: string; count: number; someGames: boolean };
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

export async function shiftsFor(eventIds: number[]): Promise<ShiftRow[]> {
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
      attendance: shifts.attendance,
      attendanceNote: shifts.attendanceNote,
      runningLateMinutes: shifts.runningLateMinutes,
      runningLateAt: shifts.runningLateAt,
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
