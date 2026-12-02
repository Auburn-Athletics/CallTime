import "server-only";
import { and, gte, inArray, isNotNull, lt, max, min } from "drizzle-orm";
import { getDb } from "@/db";
import { events, shifts, unavailability } from "@/db/schema";
import { blocks } from "@/lib/availability";
import { features } from "@/lib/features";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { addDays } from "@/lib/time";
import { listPeople, type PersonWithPositions } from "./catalog";
import { slotsBetween } from "./lists";
import { weekHours } from "./pickups";
import { listLeave } from "./punches";

/** Within this many hours of the weekly limit counts as close (the crew picker and Week Ahead use 3 too). */
export const CLOSE_TO_LIMIT_HOURS = 3;
/** No shift in this many days puts someone on the "No Shift in 2+ Weeks" list. */
export const IDLE_DAYS = 14;

/** Active staff who can be put on a shift: approved for at least one position. */
const schedulable = (staff: PersonWithPositions[]) => staff.filter((p) => p.active && p.approved && !p.removedAt && p.positionIds.length);

export type CloseToLimit = { person: PersonWithPositions; hours: number; limit: number };

/**
 * Close to Hour Limits (Jake, 2026-11-13): who is within 3 hours of their weekly limit, or over it,
 * in the week containing `day`, counting the shifts they're scheduled on. Most of their limit used first.
 */
export async function closeToHourLimits(day: string): Promise<CloseToLimit[]> {
  if (!features().hourLimits) return [];
  const [staff, limits] = await Promise.all([listPeople(), weeklyLimits()]);
  const active = schedulable(staff);
  const hours = await weekHours(
    active.map((p) => p.id),
    day,
  );
  return active
    .map((p) => ({ person: p, hours: hours.get(p.id) ?? 0, limit: personLimit(p, limits, day) }))
    .filter((x): x is CloseToLimit => x.limit != null && x.hours > 0 && x.hours >= x.limit - CLOSE_TO_LIMIT_HOURS)
    .sort((a, b) => b.hours / b.limit - a.hours / a.limit || a.person.lastName.localeCompare(b.person.lastName));
}

export type Idle = {
  person: PersonWithPositions;
  lastShift: string | null;
  nextShift: string | null;
  /** Games and events in the window the person couldn't work (day off, leave, or an availability block), out of `eventCount`. */
  unavailableFor: number;
  eventCount: number;
};

/**
 * No Shift in 2+ Weeks (Jake, 2026-11-13): staff with no shift that started in the last 14 days.
 * Dec 2 update (Jake): nobody is left off any more. Each row says how many of the games and events in those
 * 14 days the person was unavailable for (a day off, leave, or an availability block that overlaps it), so a
 * scheduler can tell "wasn't free" from "wasn't scheduled". Longest without a shift first.
 */
export async function idleStaff(day: string): Promise<Idle[]> {
  const from = addDays(day, -IDLE_DAYS);
  const end = addDays(day, 1);
  const db = await getDb();
  const staff = schedulable(await listPeople());
  const ids = staff.map((p) => p.id);
  if (!ids.length) return [];
  const worked = ["offered", "confirmed"] as const;
  const [recent, last, next, leave, offDays, slots, gameRows] = await Promise.all([
    db
      .selectDistinct({ personId: shifts.personId })
      .from(shifts)
      .where(
        and(
          inArray(shifts.personId, ids),
          inArray(shifts.status, [...worked]),
          gte(shifts.startsAt, `${from} 00:00:00`),
          lt(shifts.startsAt, `${end} 00:00:00`),
        ),
      ),
    db
      .select({ personId: shifts.personId, at: max(shifts.startsAt) })
      .from(shifts)
      .where(and(inArray(shifts.personId, ids), inArray(shifts.status, [...worked]), lt(shifts.startsAt, `${from} 00:00:00`)))
      .groupBy(shifts.personId),
    db
      .select({ personId: shifts.personId, at: min(shifts.startsAt) })
      .from(shifts)
      .where(
        and(
          inArray(shifts.personId, ids),
          inArray(shifts.status, [...worked]),
          isNotNull(shifts.publishedAt),
          gte(shifts.startsAt, `${end} 00:00:00`),
        ),
      )
      .groupBy(shifts.personId),
    listLeave(),
    db
      .select({ personId: unavailability.personId, day: unavailability.day })
      .from(unavailability)
      .where(and(inArray(unavailability.personId, ids), gte(unavailability.day, from), lt(unavailability.day, end))),
    slotsBetween(from, end),
    db
      .select({ id: events.id, groupId: events.groupId, callTime: events.callTime, startsAt: events.startsAt, endsAt: events.endsAt })
      .from(events)
      .where(and(gte(events.startsAt, `${from} 00:00:00`), lt(events.startsAt, `${end} 00:00:00`))),
  ]);
  const workedRecently = new Set(recent.map((r) => r.personId!));
  const offOf = new Map<number, Set<string>>();
  for (const r of offDays) (offOf.get(r.personId) ?? offOf.set(r.personId, new Set()).get(r.personId)!).add(r.day);
  const slotsOf = new Map<number, typeof slots>();
  for (const sl of slots) (slotsOf.get(sl.personId) ?? slotsOf.set(sl.personId, []).get(sl.personId)!).push(sl);
  const leaveOf = leave.filter((l) => l.status !== "denied" && l.status !== "cancelled" && l.startDay <= day && l.endDay >= from);
  // One game with two crews is several event rows sharing a groupId; count it once.
  const seen = new Set<number>();
  const games = gameRows.filter((g) => {
    const key = g.groupId ?? g.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const unavailableFor = (id: number) =>
    games.filter((g) => {
      const d = g.startsAt.slice(0, 10);
      return (
        offOf.get(id)?.has(d) ||
        leaveOf.some((l) => l.personId === id && l.startDay <= d && l.endDay >= d) ||
        (slotsOf.get(id) ?? []).some((sl) => blocks(sl, g.callTime, g.endsAt))
      );
    }).length;
  const lastOf = new Map(last.map((r) => [r.personId!, r.at]));
  const nextOf = new Map(next.map((r) => [r.personId!, r.at]));
  return staff
    .filter((p) => !workedRecently.has(p.id))
    .map((p) => ({
      person: p,
      lastShift: lastOf.get(p.id) ?? null,
      nextShift: nextOf.get(p.id) ?? null,
      unavailableFor: unavailableFor(p.id),
      eventCount: games.length,
    }))
    .sort((a, b) => (a.lastShift ?? "").localeCompare(b.lastShift ?? "") || a.person.lastName.localeCompare(b.person.lastName));
}
