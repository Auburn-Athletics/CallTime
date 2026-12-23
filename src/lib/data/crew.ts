import "server-only";
import { blockedDuring } from "./lists";
import { EventWithShifts, PersonWithPositions, getEventGroup, listPeople } from "./catalog";
import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { shifts, unavailability } from "@/db/schema";
import { addMinutes, dayKey } from "@/lib/time";
import { rules } from "@/lib/rules";
import { worksAt } from "@/lib/people";

export type Eligible = Pick<PersonWithPositions, "id" | "name" | "firstName" | "lastName" | "type" | "photoVersion">;

/**
 * For each position on an event, the people a scheduler may put on it:
 * active and approved, qualified for the position, approved for the event's
 * show type, not marked unavailable that day, and not already working another
 * shift that overlaps this event's time. People already on this position
 * count as eligible so they can stay selected.
 */
export async function eligibleByPosition(event: EventWithShifts, people?: PersonWithPositions[]): Promise<Record<number, Eligible[]>> {
  const db = await getDb();
  // A caller working through many games passes the roster it already loaded (Dec 1 list, Jake: Availability was slow).
  const roster = people ?? (await listPeople());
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
export const LATE_STEP = 15;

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

export type LeftOut = Pick<Eligible, "id" | "name" | "firstName" | "lastName"> & { reason: "Unavailable" | "Already booked" };

/**
 * For each position on an event, qualified people who can't be picked now, and a short reason (starting prompt,
 * Dec 23): "Unavailable" or "Already booked". The wording is neutral on purpose: schedulers must not see why someone
 * is away (leave requests are private, Jake 2026-11-27), so time off, leave and class blocks all read "Unavailable".
 * People who can come late, or who are on another position on this game, already have their own lists and are left out here.
 */
export async function leftOutByPosition(event: EventWithShifts, people?: PersonWithPositions[]): Promise<Record<number, LeftOut[]>> {
  const db = await getDb();
  const roster = people ?? (await listPeople());
  const off = await db
    .select()
    .from(unavailability)
    .where(eq(unavailability.day, dayKey(event.callTime)));
  const offIds = new Set(off.map((o) => o.personId));
  const windowStart = event.shifts.reduce((m, s) => (s.startsAt < m ? s.startsAt : m), event.callTime);
  const windowEnd = event.shifts.reduce((m, s) => (s.endsAt > m ? s.endsAt : m), event.endsAt);
  for (const id of await blockedDuring(windowStart, windowEnd)) offIds.add(id);
  const busy = await db
    .select({ personId: shifts.personId })
    .from(shifts)
    .where(and(lt(shifts.startsAt, windowEnd), gt(shifts.endsAt, windowStart), inArray(shifts.status, ["offered", "confirmed"])));
  const busyIds = new Set(busy.map((b) => b.personId));
  const [late, onShow] = await Promise.all([lateByPosition(event), onShowByPosition(event)]);

  const result: Record<number, LeftOut[]> = {};
  for (const positionId of new Set(event.shifts.map((s) => s.positionId))) {
    const taken = new Set([
      ...event.shifts.filter((s) => s.positionId === positionId).map((s) => s.personId),
      ...(late[positionId] ?? []).map((p) => p.id),
      ...(onShow[positionId] ?? []).map((p) => p.id),
    ]);
    result[positionId] = roster
      .filter((p) => !taken.has(p.id) && worksAt(p, positionId, event.showTypeId, dayKey(event.callTime)))
      .flatMap((p): LeftOut[] => {
        const reason = offIds.has(p.id) ? "Unavailable" : busyIds.has(p.id) ? "Already booked" : null;
        return reason ? [{ id: p.id, name: p.name, firstName: p.firstName, lastName: p.lastName, reason }] : [];
      })
      .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  }
  return result;
}
