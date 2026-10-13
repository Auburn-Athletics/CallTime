import "server-only";
import { and, asc, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import {
  crewTemplatePositions,
  crewTemplates,
  events,
  people,
  personPhotos,
  personPositions,
  personShowTypes,
  positions,
  shifts,
  showTypes,
  unavailability,
  type Event,
  type Person,
  type Position,
  type ShiftStatus,
  type ShowType,
} from "@/db/schema";
import { addDays, dayKey, hoursBetween } from "@/lib/time";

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
};

export type EventWithShifts = Event & { shifts: ShiftRow[] };

export type PersonWithPositions = Person & {
  positionIds: number[];
  showTypeIds: number[];
  photoVersion: string | null; // set when the person has a profile picture
};

export async function listPositions(): Promise<Position[]> {
  const db = await getDb();
  return db.select().from(positions).orderBy(asc(positions.sortOrder), asc(positions.name));
}

export async function listShowTypes(): Promise<ShowType[]> {
  const db = await getDb();
  return db.select().from(showTypes).orderBy(asc(showTypes.sortOrder), asc(showTypes.name));
}

/** Approved, active people by default: the ones a scheduler can put on shifts. */
export async function listPeople(
  opts: { includeInactive?: boolean; pendingOnly?: boolean } = {},
): Promise<PersonWithPositions[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(people)
    .where(
      opts.pendingOnly
        ? eq(people.approved, false)
        : and(eq(people.approved, true), opts.includeInactive ? undefined : eq(people.active, true)),
    )
    .orderBy(asc(people.lastName), asc(people.firstName));
  const links = await db.select().from(personPositions);
  const approvals = await db.select().from(personShowTypes);
  const photos = await db.select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt }).from(personPhotos);
  return rows.map((p) => ({
    ...p,
    photoVersion: photos.find((ph) => ph.personId === p.id)?.updatedAt ?? null,
    positionIds: links.filter((l) => l.personId === p.id).map((l) => l.positionId),
    showTypeIds: approvals.filter((a) => a.personId === p.id).map((a) => a.showTypeId),
  }));
}

export async function getPerson(id: number) {
  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, id));
  if (!person) return null;
  const links = await db.select().from(personPositions).where(eq(personPositions.personId, id));
  const approvals = await db.select().from(personShowTypes).where(eq(personShowTypes.personId, id));
  const [photo] = await db
    .select({ updatedAt: personPhotos.updatedAt })
    .from(personPhotos)
    .where(eq(personPhotos.personId, id));
  const off = await db
    .select()
    .from(unavailability)
    .where(eq(unavailability.personId, id))
    .orderBy(asc(unavailability.day));
  return {
    ...person,
    positionIds: links.map((l) => l.positionId),
    showTypeIds: approvals.map((a) => a.showTypeId),
    photoVersion: photo?.updatedAt ?? null,
    unavailable: off,
  };
}

export async function listTemplates() {
  const db = await getDb();
  const templates = await db.select().from(crewTemplates).orderBy(asc(crewTemplates.name));
  const rows = await db
    .select({
      id: crewTemplatePositions.id,
      templateId: crewTemplatePositions.templateId,
      positionId: crewTemplatePositions.positionId,
      positionName: positions.name,
      count: crewTemplatePositions.count,
    })
    .from(crewTemplatePositions)
    .innerJoin(positions, eq(positions.id, crewTemplatePositions.positionId))
    .orderBy(asc(positions.sortOrder));
  return templates.map((t) => ({ ...t, positions: rows.filter((r) => r.templateId === t.id) }));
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
    })
    .from(shifts)
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(people, eq(people.id, shifts.personId))
    .where(inArray(shifts.eventId, eventIds))
    .orderBy(asc(positions.sortOrder), asc(shifts.id));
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
        gte(events.callTime, `${fromDay} 00:00:00`),
        lt(events.callTime, `${toDay} 00:00:00`),
        showTypeId ? eq(events.showTypeId, showTypeId) : undefined,
      ),
    )
    .orderBy(asc(events.callTime));
  const all = await shiftsFor(rows.map((e) => e.id));
  return rows.map((e) => ({ ...e, shifts: all.filter((s) => s.eventId === e.id) }));
}

export async function getEvent(id: number): Promise<EventWithShifts | null> {
  const db = await getDb();
  const [event] = await db.select().from(events).where(eq(events.id, id));
  if (!event) return null;
  return { ...event, shifts: await shiftsFor([id]) };
}

export type Candidate = {
  id: number;
  name: string;
  type: Person["type"];
  qualified: boolean;
  approved: boolean; // approved for the event's show type (always true when the event has none)
  unavailable: boolean;
  conflict: string | null; // another event this person is already on at the same time
};

/**
 * Everyone who could fill a shift on this event, with the reasons a scheduler
 * might not pick them. Qualified and free people sort first.
 */
export async function candidatesFor(event: EventWithShifts): Promise<Record<number, Candidate[]>> {
  const db = await getDb();
  const roster = await listPeople();
  const day = dayKey(event.callTime);
  const off = await db.select().from(unavailability).where(eq(unavailability.day, day));
  const offIds = new Set(off.map((o) => o.personId));

  // Shifts on other events that overlap this event's call-to-end window.
  const overlapping = await db
    .select({ personId: shifts.personId, title: events.title })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(
      and(
        ne(shifts.eventId, event.id),
        lt(shifts.startsAt, event.endsAt),
        gte(shifts.endsAt, event.callTime),
        inArray(shifts.status, ["offered", "confirmed"]),
      ),
    );
  const conflictBy = new Map<number, string>();
  for (const o of overlapping) if (o.personId) conflictBy.set(o.personId, o.title);

  const result: Record<number, Candidate[]> = {};
  for (const positionId of new Set(event.shifts.map((s) => s.positionId))) {
    result[positionId] = roster
      .map((p) => ({
        id: p.id,
        name: p.name,
        type: p.type,
        qualified: p.positionIds.includes(positionId),
        approved: event.showTypeId == null || p.showTypeIds.includes(event.showTypeId),
        unavailable: offIds.has(p.id),
        conflict: conflictBy.get(p.id) ?? null,
      }))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }
  return result;
}

function rank(c: Candidate) {
  return (c.qualified ? 0 : 8) + (c.approved ? 0 : 4) + (c.unavailable ? 2 : 0) + (c.conflict ? 1 : 0);
}

export async function upcomingShiftsFor(personId: number, fromDay: string) {
  const db = await getDb();
  return db
    .select({
      id: shifts.id,
      eventId: events.id,
      title: events.title,
      positionName: positions.name,
      status: shifts.status,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(and(eq(shifts.personId, personId), gte(shifts.startsAt, `${fromDay} 00:00:00`)))
    .orderBy(asc(shifts.startsAt));
}

export type HoursRow = {
  personId: number;
  name: string;
  type: Person["type"];
  shifts: number;
  hours: number;
};

/** Confirmed hours per person for shifts starting in [fromDay, toDay). */
export async function hoursReport(fromDay: string, toDay: string) {
  const db = await getDb();
  const rows = await db
    .select({
      personId: people.id,
      name: people.name,
      type: people.type,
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
      ),
    )
    .orderBy(asc(people.name), asc(shifts.startsAt));

  const totals = new Map<number, HoursRow>();
  for (const r of rows) {
    const t = totals.get(r.personId) ?? { personId: r.personId, name: r.name, type: r.type, shifts: 0, hours: 0 };
    t.shifts += 1;
    t.hours += hoursBetween(r.startsAt, r.endsAt);
    totals.set(r.personId, t);
  }
  return { detail: rows, totals: [...totals.values()] };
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
  return db
    .select({
      shiftId: shifts.id,
      personId: people.id,
      name: people.name,
      eventId: events.id,
      title: events.title,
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
      ),
    )
    .orderBy(asc(shifts.startsAt), asc(people.name));
}

/** Active people whose birthday falls within `days` days from `fromDay`, soonest first. */
export async function birthdaysWithin(fromDay: string, days: number) {
  const roster = await listPeople();
  const window = Array.from({ length: days }, (_, i) => addDays(fromDay, i));
  return roster
    .filter((p) => p.birthday)
    .map((p) => ({ id: p.id, name: p.name, birthday: p.birthday!, on: window.find((d) => d.slice(5) === p.birthday!.slice(5)) }))
    .filter((p): p is typeof p & { on: string } => !!p.on)
    .sort((a, b) => a.on.localeCompare(b.on));
}

export async function openShiftsSoon(fromDay: string, days: number) {
  const list = await listEvents(fromDay, addDays(fromDay, days));
  return list
    .map((e) => ({ event: e, open: e.shifts.filter((s) => s.status === "open" || s.status === "declined") }))
    .filter((x) => x.open.length > 0);
}

export async function getPhoto(personId: number) {
  const db = await getDb();
  const [photo] = await db.select().from(personPhotos).where(eq(personPhotos.personId, personId));
  return photo ?? null;
}
