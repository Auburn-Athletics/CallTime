import "server-only";
import { and, eq, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, personAchievements, achievements, positions, shifts, showTypes } from "@/db/schema";
import { sportOf } from "@/lib/matchup-sports";
import { termOf, type Term } from "@/lib/tardies";
import { addDays, hoursBetween } from "@/lib/time";

// Semester Wrap (Jake, 2026-11-17): a few full-screen cards at the end of each semester, like a year-in-review:
// games, hours, top sport and position, the coworker they worked the most games with, and achievements. Never pay.
// Semesters are the same as for tardies: Spring Jan–May, Summer Jun–Jul, Fall Aug–Dec.

export type SemesterWrap = {
  term: Term;
  games: number;
  shifts: number;
  hours: number;
  sports: number;
  topSport: { label: string; count: number } | null;
  topPosition: { name: string; count: number } | null;
  topShow: { name: string; count: number } | null;
  /** The coworker on the most of the same games. */
  crewmate: { name: string; games: number } | null;
  /** Their biggest game day: the date with the most hours. */
  longestDay: { day: string; hours: number } | null;
  achievements: string[];
  firstGame: string | null;
  lastGame: string | null;
};

/** The wrap is offered from 3 weeks before a semester ends until 4 weeks after. Null outside that. */
export function wrapTerm(day: string): Term | null {
  const now = termOf(day);
  if (day >= addDays(now.end, -21)) return now;
  const before = termOf(addDays(now.from, -1));
  return day < addDays(before.end, 28) ? before : null;
}

const top = (m: Map<string, number>) => {
  const best = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? { name: best[0], count: best[1] } : null;
};
const bump = (m: Map<string, number>, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);

/** Someone's semester: confirmed shifts that started in it and have ended, not marked a no-show or excused. */
export async function semesterWrap(personId: number, term: Term, now: string): Promise<SemesterWrap> {
  const db = await getDb();
  const rows = await db
    .select({
      eventId: shifts.eventId,
      groupId: events.groupId,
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
        gte(shifts.startsAt, `${term.from} 00:00:00`),
        lt(shifts.startsAt, `${term.end} 00:00:00`),
        lt(shifts.endsAt, now),
      ),
    );
  const games = new Set<number>();
  const byPosition = new Map<string, number>();
  const bySport = new Map<string, number>();
  const byShow = new Map<string, number>();
  const byDay = new Map<string, number>();
  let hours = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const r of rows) {
    const h = hoursBetween(r.startsAt, r.endsAt);
    hours += h;
    bump(byPosition, r.positionName);
    bump(byDay, r.startsAt.slice(0, 10), h);
    if (!first || r.startsAt < first) first = r.startsAt;
    if (!last || r.startsAt > last) last = r.startsAt;
    if (games.has(r.eventId)) continue;
    games.add(r.eventId);
    const sport = sportOf(r);
    if (sport) bump(bySport, sport.label);
    if (r.showTypeName) bump(byShow, r.showTypeName);
  }

  // Their crewmate: who else worked the same games (both crews of a grouped game count as one game).
  let crewmate: SemesterWrap["crewmate"] = null;
  if (games.size) {
    const gameIds = [...games];
    const groupOf = new Map(rows.map((r) => [r.eventId, r.groupId ?? r.eventId]));
    const others = await db
      .select({ eventId: shifts.eventId, groupId: events.groupId, personId: shifts.personId, first: people.firstName, last: people.lastName })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(people, eq(people.id, shifts.personId))
      .where(
        and(
          inArray(events.groupId, [...new Set(groupOf.values())]),
          eq(shifts.status, "confirmed"),
          ne(shifts.personId, personId),
          isNull(shifts.attendance),
        ),
      );
    const sameGame = await db
      .select({ eventId: shifts.eventId, groupId: events.groupId, personId: shifts.personId, first: people.firstName, last: people.lastName })
      .from(shifts)
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(people, eq(people.id, shifts.personId))
      .where(and(inArray(shifts.eventId, gameIds), eq(shifts.status, "confirmed"), ne(shifts.personId, personId), isNull(shifts.attendance)));
    const shared = new Map<number, { name: string; games: Set<number> }>();
    for (const o of [...others, ...sameGame]) {
      const g = o.groupId ?? o.eventId;
      const entry = shared.get(o.personId!) ?? { name: `${o.first} ${o.last}`, games: new Set<number>() };
      entry.games.add(g);
      shared.set(o.personId!, entry);
    }
    const best = [...shared.values()].sort((a, b) => b.games.size - a.games.size || a.name.localeCompare(b.name))[0];
    if (best) crewmate = { name: best.name, games: best.games.size };
  }

  const earned = await db
    .select({ name: achievements.name })
    .from(personAchievements)
    .innerJoin(achievements, eq(achievements.id, personAchievements.achievementId))
    .where(
      and(
        eq(personAchievements.personId, personId),
        gte(personAchievements.awardedAt, `${term.from} 00:00:00`),
        lt(personAchievements.awardedAt, `${term.end} 00:00:00`),
      ),
    );
  const day = top(byDay);
  const sport = top(bySport);
  return {
    term,
    games: games.size,
    shifts: rows.length,
    hours: Math.round(hours * 10) / 10,
    sports: bySport.size,
    topSport: sport && { label: sport.name, count: sport.count },
    topPosition: top(byPosition),
    topShow: top(byShow),
    crewmate,
    longestDay: day && { day: day.name, hours: Math.round(day.count * 10) / 10 },
    achievements: [...new Set(earned.map((e) => e.name))],
    firstGame: first,
    lastGame: last,
  };
}
