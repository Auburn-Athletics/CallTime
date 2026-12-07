import "server-only";
import { blockedDuring } from "./lists";
import { LeaveRow, listLeave } from "./punches";
import { OpenShiftOffer } from "./clock-state";
import { Eligible } from "./crew";
import { getEvent, listPeople } from "./catalog";
import { features } from "@/lib/features";
import { inDepartment, myDepartmentIds } from "@/lib/department";
import { and, asc, count, eq, gt, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, personPhotos, positions, shifts, unavailability, pickupRequests, publishRequests, type Person } from "@/db/schema";
import { addDays, dayKey, formatHours, hoursBetween, weekStart } from "@/lib/time";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { worksAt } from "@/lib/people";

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
  const limit = personLimit(person, limits, day);
  const scheduled = hours.get(person.id) ?? 0;
  return { own: person.weeklyHourLimit, fallback, limit, scheduled, left: limit == null ? null : limit - scheduled };
}

export type PickupShift = { id: number; eventId: number; positionId: number; startsAt: string; endsAt: string; showTypeId: number | null };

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
      const limit = personLimit({ type, weeklyHourLimit, employeeTypeId }, limits, dayKey(shift.startsAt));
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

export type Who = { id: number; firstName: string; lastName: string; photoVersion: string | null };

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
  swaps: { id: number; note: string | null; createdAt: string; requester: Who; partner: Who; from: SwapSide; to: SwapSide; problem: string | null }[];
  /** Schedulers who finished a stretch of schedule and asked an administrator to publish it (Nov 30 list, Jake). */
  publish: { id: number; person: Who; fromDay: string; toDay: string; note: string | null; createdAt: string; shifts: number }[];
};
export type SwapSide = { eventId: number; title: string; positionName: string; startsAt: string; endsAt: string };

export async function adminRequests(now: string): Promise<AdminRequests> {
  const db = await getDb();
  // Loaded here rather than imported at the top: src/lib/swaps.ts uses this file.
  const { openSwaps, swapProblem } = await import("@/lib/swaps");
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
  // Ready to Publish requests: each with how many shifts in its dates are still unpublished; finished ones drop off.
  const readyRows = await db
    .select({
      id: publishRequests.id,
      fromDay: publishRequests.fromDay,
      toDay: publishRequests.toDay,
      note: publishRequests.note,
      createdAt: publishRequests.createdAt,
      personId: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
    })
    .from(publishRequests)
    .innerJoin(people, eq(people.id, publishRequests.requesterId))
    .where(and(isNull(publishRequests.doneAt), await inDepartment(publishRequests.departmentId)))
    .orderBy(asc(publishRequests.createdAt));
  const publish: AdminRequests["publish"] = [];
  for (const r of readyRows) {
    const [{ n }] = await db
      .select({ n: count() })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .where(
        and(
          isNull(shifts.publishedAt),
          gte(shifts.startsAt, `${r.fromDay} 00:00:00`),
          lt(shifts.startsAt, `${addDays(r.toDay, 1)} 00:00:00`),
          await inDepartment(events.departmentId),
        ),
      );
    if (n > 0)
      publish.push({
        id: r.id,
        person: who(r.personId, r.firstName, r.lastName),
        fromDay: r.fromDay,
        toDay: r.toDay,
        note: r.note,
        createdAt: r.createdAt,
        shifts: n,
      });
  }
  return {
    publish,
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
    swaps: await Promise.all(
      swaps
        .filter((s) => s.from.startsAt > now && s.to.startsAt > now)
        .map(async (s) => {
          const side = ({ eventId, title, positionName, startsAt, endsAt }: SwapSide) => ({ eventId, title, positionName, startsAt, endsAt });
          return {
            id: s.id,
            note: s.note,
            createdAt: s.createdAt,
            requester: who(s.requester.id, s.requester.firstName, s.requester.lastName),
            partner: who(s.partner.id, s.partner.firstName, s.partner.lastName),
            from: side(s.from),
            to: side(s.to),
            // Shown on the swap so the administrator knows why Approve would fail (Nov 27 list, Jake).
            problem: await swapProblem(s.from, s.to, now),
          };
        }),
    ),
  };
}

export type HourAdd = {
  personId: number;
  startsAt: string;
  endsAt: string;
  /** The shift they're already on that this replaces (new times for it), so its hours aren't counted twice. */
  was?: { startsAt: string; endsAt: string };
};

/**
 * Who would go over their weekly hour limit if these were added (Dec 7 list, Jake: limits must be enforced everywhere
 * someone is put on a shift, not just in the crew picker). Adds in the same call count toward each other. Each is
 * "First Last (7.5 of 10 hrs)": hours that week with the shift, then the limit.
 */
export async function overHourLimit(adds: HourAdd[]): Promise<string[]> {
  if (!adds.length) return [];
  const [limits, roster] = await Promise.all([weeklyLimits(), listPeople()]);
  const weeks = new Map<string, number>();
  const base = new Map<string, number>();
  const over = new Map<string, string>();
  for (const a of adds) {
    const p = roster.find((x) => x.id === a.personId);
    const limit = p ? personLimit(p, limits, dayKey(a.startsAt)) : null;
    if (!p || limit == null) continue;
    const week = weekStart(dayKey(a.startsAt));
    const key = `${a.personId}|${week}`;
    if (!base.has(key)) base.set(key, (await weekHours([a.personId], week)).get(a.personId) ?? 0);
    let hours = weeks.get(key) ?? base.get(key)!;
    if (a.was && weekStart(dayKey(a.was.startsAt)) === week) hours -= hoursBetween(a.was.startsAt, a.was.endsAt);
    hours += hoursBetween(a.startsAt, a.endsAt);
    weeks.set(key, hours);
    if (hours > limit + 1e-9) over.set(key, `${p.name} (${formatHours(hours)} of ${limit} hrs)`);
  }
  return [...over.values()];
}
