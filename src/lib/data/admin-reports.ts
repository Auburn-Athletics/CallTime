import "server-only";
import { peopleInDepartment } from "@/lib/department";
import { and, desc, eq, gte, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { people, personPhotos, shifts, availabilitySlots, shiftReleases, type Person } from "@/db/schema";
import { addDays } from "@/lib/time";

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
export function addMonthsTo(month: string, n: number) {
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
