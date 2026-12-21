import "server-only";
import { and, eq, gte, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, shifts } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { seasonOf } from "@/lib/season-stats";
import { sportOf } from "@/lib/matchup-sports";
import { hoursBetween, nowLocal } from "@/lib/time";

export type SeasonColumn = { label: string; from: string; to: string };
export type SeasonRow = { key: string; name: string; hours: number[]; shifts: number[] };
export type SeasonComparison = { seasons: SeasonColumn[]; people: SeasonRow[]; sports: SeasonRow[] };

/**
 * Season Over Season (Dec 21 list, Jake): hours and shifts worked in each of the last few seasons (August 1 to July 31,
 * as on Season Stats), per person and per sport, oldest season first. Counts the same shifts Season Stats does: confirmed,
 * over, and not marked a no-show or excused. Shifts imported from Humanity's Work History aren't included.
 */
export async function seasonComparison(count = 4): Promise<SeasonComparison> {
  const now = nowLocal();
  const current = seasonOf(now.slice(0, 10));
  const startYear = Number(current.from.slice(0, 4));
  const seasons: SeasonColumn[] = Array.from({ length: count }, (_, i) => {
    const s = seasonOf(`${startYear - (count - 1 - i)}-09-01`);
    return { label: i === count - 1 ? `${s.label} (so far)` : s.label, from: s.from, to: s.to };
  });
  const db = await getDb();
  const rows = await db
    .select({
      personId: people.id,
      name: people.name,
      sport: events.sport,
      title: events.title,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
    })
    .from(shifts)
    .innerJoin(people, eq(people.id, shifts.personId))
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(
      and(
        eq(shifts.status, "confirmed"),
        isNull(shifts.attendance),
        gte(shifts.startsAt, seasons[0].from),
        lt(shifts.endsAt, now),
        await inDepartment(events.departmentId),
      ),
    );
  const byPerson = new Map<string, SeasonRow>();
  const bySport = new Map<string, SeasonRow>();
  const add = (map: Map<string, SeasonRow>, key: string, name: string, i: number, h: number) => {
    const row = map.get(key) ?? { key, name, hours: seasons.map(() => 0), shifts: seasons.map(() => 0) };
    row.hours[i] += h;
    row.shifts[i] += 1;
    map.set(key, row);
  };
  for (const r of rows) {
    const i = seasons.findIndex((s) => r.startsAt >= s.from && r.startsAt < s.to);
    if (i < 0) continue;
    const h = hoursBetween(r.startsAt, r.endsAt);
    add(byPerson, String(r.personId), r.name, i, h);
    const sport = sportOf({ sport: r.sport, title: r.title });
    add(bySport, sport?.key ?? "other", sport?.label ?? (r.sport || "Other"), i, h);
  }
  const last = seasons.length - 1;
  const order = (a: SeasonRow, b: SeasonRow) =>
    b.hours[last] - a.hours[last] || b.hours.reduce((n, x) => n + x, 0) - a.hours.reduce((n, x) => n + x, 0) || a.name.localeCompare(b.name);
  return { seasons, people: [...byPerson.values()].sort(order), sports: [...bySport.values()].sort(order) };
}
