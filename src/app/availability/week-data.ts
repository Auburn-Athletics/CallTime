import "server-only";
import type { DayEntry } from "@/components/availability-week";
import { and, gte, lt, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { unavailability } from "@/db/schema";
import { blocks, occursOn, repeatLabel, repeatList } from "@/lib/availability";
import { eligibleByPosition, getPerson, listEvents, listPeople, slotsBetween, upcomingShiftsFor } from "@/lib/data";
import type { EventWithShifts, PersonWithPositions } from "@/lib/data";
import { inDepartment } from "@/lib/department";
import { events as eventsTable } from "@/db/schema";
import { availabilityDueFor } from "@/lib/availability-reminders";
import { addDays, dayKey, formatTime, weekStart } from "@/lib/time";

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * One person's unavailable times for the Sunday–Saturday week holding `date`:
 * their availability slots, plus whole days marked off or on approved leave,
 * and their own shifts that week so conflicts show (Jake, 2026-11-26). An
 * employee's own page passes publishedOnly so unpublished shifts stay hidden.
 */
export async function availabilityWeek(personId: number, date: string | undefined, today: string, opts: { publishedOnly?: boolean } = {}) {
  const start = weekStart(isDay(date) ? date! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const [person, slots, allSlots, shifts] = await Promise.all([
    getPerson(personId),
    slotsBetween(days[0], addDays(days[6], 1), personId),
    slotsBetween(today, "9999-12-31", personId),
    upcomingShiftsFor(personId, days[0], opts),
  ]);
  const entries: Record<string, DayEntry[]> = {};
  for (const d of days) {
    const list: DayEntry[] = [];
    for (const u of person?.unavailable.filter((u) => u.day === d) ?? []) {
      list.push({ kind: "day", key: `u${u.id}`, label: u.leaveRequestId ? "On leave" : `Unavailable all day${u.reason ? ` · ${u.reason}` : ""}` });
    }
    for (const s of slots.filter((s) => occursOn(s, d))) {
      list.push({
        kind: "slot",
        key: `s${s.id}`,
        label: s.startTime && s.endTime ? `${formatTime(`${d} ${s.startTime}:00`)} – ${formatTime(`${d} ${s.endTime}:00`)}` : "All day",
        repeat: repeatLabel(s),
        slot: {
          id: s.id,
          startDay: s.startDay,
          startTime: s.startTime,
          endTime: s.endTime,
          repeatDays: repeatList(s),
          untilDay: s.untilDay,
          notes: s.notes,
        },
      });
    }
    for (const sh of shifts.filter((sh) => sh.startsAt.startsWith(d))) {
      list.push({
        kind: "shift",
        key: `sh${sh.id}`,
        label: `${formatTime(sh.startsAt)} ${sh.positionName}`,
        title: sh.title,
      });
    }
    entries[d] = list;
  }
  // Repeating times that are still going, for the summary under the week.
  const repeating = allSlots
    .filter((s) => repeatList(s).length)
    .map((s) => ({
      id: s.id,
      time: s.startTime && s.endTime ? `${formatTime(`2000-01-01 ${s.startTime}:00`)} – ${formatTime(`2000-01-01 ${s.endTime}:00`)}` : "All day",
      repeat: repeatLabel(s),
      notes: s.notes,
    }));
  const due = person ? await availabilityDueFor(person, today) : null;
  // Copy This Week fills the rest of the month the week ends in.
  const monthEnd = lastDayOfMonth(days[6]);
  const copyable = slots.filter((s) => !repeatList(s).length && !s.notes?.startsWith("Released shift:")).length;
  return {
    person,
    days,
    entries,
    repeating,
    prev: addDays(start, -7),
    next: addDays(start, 7),
    due,
    copy: monthEnd > days[6] ? { through: monthEnd, count: copyable } : null,
  };
}

/** The last day of the month `day` is in. */
export function lastDayOfMonth(day: string) {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return addDays(d.toISOString().slice(0, 10), -1);
}

/** The hours the Free by Hour grid covers: 6 AM to midnight, an hour at a time. */
export const TEAM_HOURS = Array.from({ length: 18 }, (_, i) => i + 6);

/**
 * Everyone's availability for the Sunday–Saturday week holding `date` (All employees view, or just `only`, the
 * employees picked on Availability): who is free at each game's call time, how many are free each hour, and who is
 * unavailable when.
 */
export async function teamAvailabilityWeek(date: string | undefined, today: string, only?: number[], loaded?: PersonWithPositions[]) {
  const start = weekStart(isDay(date) ? date! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const db = await getDb();
  // The page already loaded everyone for its picker; loading them again was most of this tab's wait (Dec 1 list, Jake).
  const roster = loaded ?? (await listPeople());
  const [staff, slots, offDays, weekGames, around] = await Promise.all([
    Promise.resolve(only ? roster.filter((p) => only.includes(p.id)) : roster),
    slotsBetween(days[0], addDays(days[6], 1)),
    db
      .select()
      .from(unavailability)
      .where(and(gte(unavailability.day, days[0]), lte(unavailability.day, days[6]))),
    listEvents(days[0], addDays(days[6], 1)),
    gameCallTimes(addDays(start, -14), addDays(start, 7 * 7)),
  ]);
  const ids = new Set(staff.map((p) => p.id));
  const nameOf = new Map(staff.map((p) => [p.id, p.name]));
  const mySlots = slots.filter((s) => ids.has(s.personId));
  const myOff = offDays.filter((u) => ids.has(u.personId));
  const pad = (n: number) => String(n).padStart(2, "0");

  // grid[day][hour] = how many are free for that whole hour.
  const grid: Record<string, number[]> = {};
  for (const d of days) {
    const offAllDay = new Set(myOff.filter((u) => u.day === d).map((u) => u.personId));
    grid[d] = TEAM_HOURS.map((h) => {
      const from = `${d} ${pad(h)}:00:00`;
      const to = h === 23 ? `${addDays(d, 1)} 00:00:00` : `${d} ${pad(h + 1)}:00:00`;
      const busy = new Set(offAllDay);
      for (const s of mySlots) if (!busy.has(s.personId) && blocks(s, from, to)) busy.add(s.personId);
      return staff.length - busy.size;
    });
  }

  // Games and conflicts by hour (Nov 27 list, Jake: "14 of 14 free" said nothing): how many games run in each hour,
  // and who is scheduled then but marked unavailable or off.
  const gameGrid: Record<string, number[]> = {};
  const conflicts: Record<string, string[][]> = {};
  for (const d of days) {
    const offAllDay = new Set(myOff.filter((u) => u.day === d).map((u) => u.personId));
    gameGrid[d] = [];
    conflicts[d] = [];
    TEAM_HOURS.forEach((h, i) => {
      const from = `${d} ${pad(h)}:00:00`;
      const to = h === 23 ? `${addDays(d, 1)} 00:00:00` : `${d} ${pad(h + 1)}:00:00`;
      let n = 0;
      const names = new Set<string>();
      for (const g of weekGames) {
        const shifts = g.shifts.filter((s) => s.startsAt < to && s.endsAt > from);
        if (shifts.length || (g.callTime < to && g.callTime >= from)) n++;
        for (const s of shifts) {
          if (!s.personId || !ids.has(s.personId)) continue;
          const off = offAllDay.has(s.personId) || mySlots.some((sl) => sl.personId === s.personId && blocks(sl, from, to));
          if (off) names.add(nameOf.get(s.personId)!);
        }
      }
      gameGrid[d][i] = n;
      conflicts[d][i] = [...names].sort();
    });
  }

  // Who can't work when, day by day.
  const out: Record<string, { personId: number; name: string; label: string }[]> = {};
  for (const d of days) {
    const list: { personId: number; name: string; label: string }[] = [];
    for (const u of myOff.filter((u) => u.day === d))
      list.push({
        personId: u.personId,
        name: nameOf.get(u.personId)!,
        label: u.leaveRequestId ? "On leave" : `All day${u.reason ? ` · ${u.reason}` : ""}`,
      });
    for (const s of mySlots.filter((s) => occursOn(s, d))) {
      if (list.some((x) => x.personId === s.personId && x.label.startsWith("All day"))) continue;
      list.push({
        personId: s.personId,
        name: nameOf.get(s.personId)!,
        label: s.startTime && s.endTime ? `${formatTime(`${d} ${s.startTime}:00`)} – ${formatTime(`${d} ${s.endTime}:00`)}` : "All day",
      });
    }
    out[d] = list.sort((a, b) => a.name.localeCompare(b.name));
  }
  const games = await gameCoverWeek(days, today, only, { roster, weekGames });
  // The weeks around this one with how many games each has, so busy weeks stand out in the week picker.
  const ahead = Array.from({ length: 8 }, (_, i) => addDays(start, (i - 2) * 7));
  const weeks = ahead.map((w) => ({
    start: w,
    games: around.filter((t) => t >= `${w} 00:00:00` && t < `${addDays(w, 7)} 00:00:00`).length,
  }));
  return { days, total: staff.length, grid, gameGrid, conflicts, weeks, games, unavailable: out, prev: addDays(start, -7), next: addDays(start, 7) };
}

/** One position on one game: spots still empty, and how many qualified people are free at its call time. */
export type PositionCover = { positionId: number; name: string; open: number; free: number };
export type GameCover = { id: number; title: string; day: string; callTime: string; positions: PositionCover[] };

/**
 * Free at Game Times (review, Jake 2026-11-26): for each game in the week from `today` on, each position's empty
 * spots next to how many people could still take one — qualified and approved for the show type, not off that day,
 * not blocked by an unavailable time, and not working anything else then (the same rules as the crew picker).
 * With `only`, just the employees picked on Availability are counted.
 */
export async function gameCoverWeek(
  days: string[],
  today: string,
  only?: number[],
  loaded?: { roster?: PersonWithPositions[]; weekGames?: EventWithShifts[] },
): Promise<GameCover[]> {
  const from = days[0] > today ? days[0] : today;
  if (from > days[6]) return [];
  const roster = loaded?.roster ?? (await listPeople());
  // The week's games are usually in hand already; from today on is the part that can still be crewed.
  const games = loaded?.weekGames ? loaded.weekGames.filter((g) => g.callTime >= `${from} 00:00:00`) : await listEvents(from, addDays(days[6], 1));
  // Each game's check is its own set of lookups; running them side by side instead of one after another.
  const eligibles = await Promise.all(games.map((g) => eligibleByPosition(g, roster)));
  const out: GameCover[] = [];
  for (const [i, g] of games.entries()) {
    const eligible = eligibles[i];
    const positions = new Map<number, PositionCover>();
    for (const s of g.shifts) {
      const row = positions.get(s.positionId) ?? { positionId: s.positionId, name: s.positionName, open: 0, free: 0 };
      if (!s.personId) row.open++;
      positions.set(s.positionId, row);
    }
    for (const row of positions.values()) {
      const onIt = new Set(g.shifts.filter((s) => s.positionId === row.positionId && s.personId).map((s) => s.personId));
      row.free = (eligible[row.positionId] ?? []).filter((p) => !onIt.has(p.id) && (!only || only.includes(p.id))).length;
    }
    out.push({
      id: g.id,
      title: g.title,
      day: dayKey(g.callTime),
      callTime: g.callTime,
      positions: [...positions.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name)),
    });
  }
  return out.sort((a, b) => a.callTime.localeCompare(b.callTime));
}

/** Just the call times of games in a stretch of days, for counting games per week without loading their crews. */
async function gameCallTimes(fromDay: string, toDay: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ callTime: eventsTable.callTime })
    .from(eventsTable)
    .where(
      and(
        await inDepartment(eventsTable.departmentId),
        gte(eventsTable.callTime, `${fromDay} 00:00:00`),
        lt(eventsTable.callTime, `${toDay} 00:00:00`),
      ),
    );
  return rows.map((r) => r.callTime);
}
