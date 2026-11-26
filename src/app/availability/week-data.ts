import "server-only";
import type { DayEntry } from "@/components/availability-week";
import { and, gte, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { unavailability } from "@/db/schema";
import { blocks, occursOn, repeatLabel, repeatList } from "@/lib/availability";
import { getPerson, listPeople, slotsBetween, upcomingShiftsFor } from "@/lib/data";
import { availabilityDueFor } from "@/lib/availability-reminders";
import { addDays, formatTime, weekStart } from "@/lib/time";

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

/** The hours the "most available" grid covers: 6 AM to midnight, an hour at a time. */
export const TEAM_HOURS = Array.from({ length: 18 }, (_, i) => i + 6);

/**
 * Everyone's availability for the Sunday–Saturday week holding `date`
 * (administrators' All employees view): how many active staff are free in
 * each hour of each day, the best stretches of the week, and who is
 * unavailable when.
 */
/** When the most people are free in a week: everyone active, or just `only` (the employees picked on Availability). */
export async function teamAvailabilityWeek(date: string | undefined, today: string, only?: number[]) {
  const start = weekStart(isDay(date) ? date! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const db = await getDb();
  const [staff, slots, offDays] = await Promise.all([
    listPeople().then((all) => (only ? all.filter((p) => only.includes(p.id)) : all)),
    slotsBetween(days[0], addDays(days[6], 1)),
    db
      .select()
      .from(unavailability)
      .where(and(gte(unavailability.day, days[0]), lte(unavailability.day, days[6]))),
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

  // The best stretches: neighbouring hours on a day with the same count joined, most people first, then longest.
  const windows: { day: string; from: number; to: number; count: number }[] = [];
  for (const d of days) {
    TEAM_HOURS.forEach((h, i) => {
      const last = windows.at(-1);
      if (last && last.day === d && last.to === h && last.count === grid[d][i]) last.to = h + 1;
      else windows.push({ day: d, from: h, to: h + 1, count: grid[d][i] });
    });
  }
  const best = windows
    .sort((a, b) => b.count - a.count || b.to - b.from - (a.to - a.from) || a.day.localeCompare(b.day) || a.from - b.from)
    .slice(0, 6);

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
  return { days, total: staff.length, grid, best, unavailable: out, prev: addDays(start, -7), next: addDays(start, 7) };
}
