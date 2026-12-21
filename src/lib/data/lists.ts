import "server-only";
import { EventWithShifts, listEvents, listPeople, positionOrder } from "./catalog";
import { inDepartment } from "@/lib/department";
import { createHash } from "node:crypto";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  documents,
  events,
  people,
  personPhotos,
  positions,
  shifts,
  showTypes,
  unavailability,
  availabilitySlots,
  notifications,
  type Person,
} from "@/db/schema";
import { blocks, occursOn } from "@/lib/availability";
import { historyTotals } from "./work-history";
import { addDays, formatTime, hoursBetween, nowLocal } from "@/lib/time";

/**
 * Whether someone has a published shift from `fromDay` on: schedulers and administrators who also work
 * shifts get the My Schedule tab then (Jake, 2026-11-26).
 */
export async function hasUpcomingShifts(personId: number, fromDay: string) {
  const db = await getDb();
  const [row] = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(eq(shifts.personId, personId), gte(shifts.startsAt, `${fromDay} 00:00:00`), isNotNull(shifts.publishedAt)))
    .limit(1);
  return !!row;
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
      // Running Late (Jake, 2026-11-17).
      runningLateMinutes: shifts.runningLateMinutes,
      runningLateAt: shifts.runningLateAt,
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

/**
 * Active people whose birthday falls within `days` days from `fromDay`, soonest first. Only the
 * month and day of a birthday count (they're stored in the year 2000). `shownOnly` keeps people who
 * turned on Show My Birthday (plus `alsoId`, so the birthday person still sees their own greeting).
 */
export async function birthdaysWithin(fromDay: string, days: number, opts: { shownOnly?: boolean; alsoId?: number } = {}) {
  const roster = await listPeople();
  const window = Array.from({ length: days }, (_, i) => addDays(fromDay, i));
  return roster
    .filter((p) => p.birthday && (!opts.shownOnly || p.showBirthday || p.id === opts.alsoId))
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

/**
 * Just when someone's photo last changed (the "?v=" on their picture's link). Every signed-in request asks this, so
 * it leaves the photo's bytes in the database (getPhoto reads them too).
 */
export async function getPhotoVersion(personId: number) {
  const db = await getDb();
  const [photo] = await db.select({ updatedAt: personPhotos.updatedAt }).from(personPhotos).where(eq(personPhotos.personId, personId));
  return photo?.updatedAt ?? null;
}

/** Confirmed shifts and hours a person has worked since they joined, up to `beforeDay`. */
export async function hoursWorked(personId: number, beforeDay: string) {
  const db = await getDb();
  const rows = await db
    .select({ startsAt: shifts.startsAt, endsAt: shifts.endsAt })
    .from(shifts)
    // The same shifts Season Stats counts (Dec 1 list, Jake: hours disagreed between pages): confirmed, over, and not
    // marked a no-show or excused. Before, one still to come today or one marked no-show added to the total.
    .where(
      and(
        eq(shifts.personId, personId),
        eq(shifts.status, "confirmed"),
        isNull(shifts.attendance),
        lt(shifts.startsAt, `${beforeDay} 00:00:00`),
        lt(shifts.endsAt, nowLocal()),
      ),
    );
  // Shifts worked before CallTime, imported from Humanity (Work History, 2026-11-23), count too.
  const before = await historyTotals(personId, beforeDay);
  return { shifts: rows.length + before.shifts, hours: rows.reduce((n, r) => n + hoursBetween(r.startsAt, r.endsAt), 0) + before.hours };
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

/** How long a My schedule link works before it's replaced (security review, 2026-11-18). */
export const SCHEDULE_LINK_DAYS = 365;

/** What's stored to look a My schedule link up by: the SHA-256 of its token, in hex (matches drizzle/0062). */
export const hashScheduleToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/**
 * The person a "My schedule" link belongs to: approved, active, not removed, and the link less than a year old.
 * It's looked up by hash, so the plaintext token never goes into a comparison. The link only shows things;
 * changing anything needs a sign-in (src/lib/schedule-link.ts).
 */
export async function personByScheduleToken(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) return null;
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(
      and(
        eq(people.scheduleTokenHash, hashScheduleToken(token)),
        eq(people.approved, true),
        eq(people.active, true),
        isNull(people.removedAt),
        sql`${people.scheduleTokenCreatedAt} > localtimestamp - make_interval(days => ${SCHEDULE_LINK_DAYS})`,
      ),
    );
  return person ?? null;
}

/** Marks a person's published shifts from fromDay on as seen, keeping the first time they saw each. */
export async function markShiftsSeen(personId: number, fromDay: string, at: string, onlyIds?: number[]) {
  // `onlyIds`: just the shifts on screen, e.g. the Dashboard's next five (Jake, 2026-11-13).
  if (onlyIds && !onlyIds.length) return;
  const db = await getDb();
  await db
    .update(shifts)
    .set({ seenAt: at })
    .where(
      and(
        eq(shifts.personId, personId),
        gte(shifts.startsAt, `${fromDay} 00:00:00`),
        isNull(shifts.seenAt),
        isNotNull(shifts.publishedAt),
        onlyIds ? inArray(shifts.id, onlyIds) : undefined,
      ),
    );
}

/** A crew member's latest notifications, newest first. */
export async function notificationsFor(personId: number, limit = 5) {
  const db = await getDb();
  return db.select().from(notifications).where(eq(notifications.personId, personId)).orderBy(desc(notifications.createdAt)).limit(limit);
}

/** How many of someone's notifications they haven't seen on the Notifications page (Nov 27 list, Jake). */
export async function unreadNotifications(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.personId, personId), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

/** Marks all of someone's notifications read, once they've opened the Notifications page. */
export async function markNotificationsRead(personId: number, at: string) {
  const db = await getDb();
  await db
    .update(notifications)
    .set({ readAt: at })
    .where(and(eq(notifications.personId, personId), isNull(notifications.readAt)));
}
