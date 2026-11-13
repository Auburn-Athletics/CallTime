import "server-only";
import { and, eq, gte, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, positions, shifts, showTypes } from "@/db/schema";
import { sportOf } from "@/lib/matchup-sports";
import { hoursBetween } from "@/lib/time";

// Season Stats (Jake, 2026-11-03): what someone has worked this season, for the card on their profile.
// A season runs August 1 to July 31, like a school year. No pay, so employees can see their own.

export type SeasonStats = {
  label: string;
  games: number;
  shifts: number;
  hours: number;
  topPosition: { name: string; count: number } | null;
  positions: number;
  sports: { key: string; label: string; count: number }[];
  first: string | null;
};

/** The season a day falls in: August 1 through July 31. */
export function seasonOf(day: string) {
  const y = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 8 ? y : y - 1;
  return { from: `${start}-08-01 00:00:00`, to: `${start + 1}-08-01 00:00:00`, label: `${start}–${String(start + 1).slice(2)} Season` };
}

/** Confirmed shifts that have ended this season (anything not over yet doesn't count). */
export async function seasonStats(personId: number, now: string): Promise<SeasonStats> {
  const season = seasonOf(now.slice(0, 10));
  const db = await getDb();
  const rows = await db
    .select({
      eventId: shifts.eventId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      positionName: positions.name,
      title: events.title,
      sport: events.sport,
      showTypeName: showTypes.name,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(
      and(
        eq(shifts.personId, personId),
        eq(shifts.status, "confirmed"),
        isNull(shifts.attendance),
        gte(shifts.startsAt, season.from),
        lt(shifts.endsAt, now),
      ),
    );
  const byPosition = new Map<string, number>();
  const bySport = new Map<string, { key: string; label: string; count: number }>();
  const games = new Set<number>();
  let hours = 0;
  for (const r of rows) {
    hours += hoursBetween(r.startsAt, r.endsAt);
    byPosition.set(r.positionName, (byPosition.get(r.positionName) ?? 0) + 1);
    if (!games.has(r.eventId)) {
      games.add(r.eventId);
      const sport = sportOf(r);
      if (sport) {
        const s = bySport.get(sport.label) ?? { key: sport.key, label: sport.label, count: 0 };
        s.count++;
        bySport.set(sport.label, s);
      }
    }
  }
  const top = [...byPosition.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return {
    label: season.label,
    games: games.size,
    shifts: rows.length,
    hours: Math.round(hours * 10) / 10,
    topPosition: top ? { name: top[0], count: top[1] } : null,
    positions: byPosition.size,
    sports: [...bySport.values()].sort((a, b) => b.count - a.count),
    first: rows.map((r) => r.startsAt).sort()[0] ?? null,
  };
}
