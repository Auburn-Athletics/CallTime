import "server-only";
import { and, eq, isNull, lt } from "drizzle-orm";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { events, people, positions, shifts, showTypes, workHistory as importedHistory } from "@/db/schema";
import { achievementsOf } from "@/lib/achievements";
import { certsOfPerson } from "@/lib/certifications";
import { sportOf } from "@/lib/matchup-sports";
import { shortSignature } from "@/lib/session-token";
import { getBranding } from "@/lib/settings";
import { hoursBetween } from "@/lib/time";

// Work History (Jake, 2026-11-17): a one-page record of what someone has worked, for a résumé or a job application.
// Shifts, games, hours, positions, sports, current certifications and achievements. Never pay. A check link
// (/verify/<code>) lets an employer confirm it with the department.

export type WorkHistory = {
  name: string;
  department: string;
  first: string | null;
  last: string | null;
  games: number;
  shifts: number;
  hours: number;
  positions: { name: string; count: number }[];
  sports: { label: string; count: number }[];
  showTypes: { name: string; count: number }[];
  certifications: string[];
  achievements: string[];
  active: boolean;
};

/** Everything they've worked: confirmed shifts that have ended and weren't marked a no-show or excused. */
export async function workHistory(personId: number, now: string, day: string): Promise<WorkHistory | null> {
  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person) return null;
  const [rows, certs, earned, branding, before] = await Promise.all([
    db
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
      .where(and(eq(shifts.personId, personId), eq(shifts.status, "confirmed"), isNull(shifts.attendance), lt(shifts.endsAt, now))),
    certsOfPerson(personId),
    achievementsOf(personId),
    getBranding(),
    // Shifts worked before CallTime, imported from Humanity (Import Work History, 2026-11-23).
    db
      .select({
        day: importedHistory.day,
        startsAt: importedHistory.startsAt,
        minutes: importedHistory.minutes,
        positionName: importedHistory.positionName,
        title: importedHistory.title,
        showTypeName: importedHistory.showTypeName,
      })
      .from(importedHistory)
      .where(and(eq(importedHistory.personId, personId), lt(importedHistory.day, day))),
  ]);
  const count = <K extends string>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const byPosition = new Map<string, number>();
  const bySport = new Map<string, number>();
  const byShow = new Map<string, number>();
  const games = new Set<number>();
  let hours = 0;
  let first: string | null = null;
  let last: string | null = null;
  for (const r of rows) {
    hours += hoursBetween(r.startsAt, r.endsAt);
    count(byPosition, r.positionName);
    if (!first || r.startsAt < first) first = r.startsAt;
    if (!last || r.startsAt > last) last = r.startsAt;
    if (games.has(r.eventId)) continue;
    games.add(r.eventId);
    const sport = sportOf(r);
    if (sport) count(bySport, sport.label);
    if (r.showTypeName) count(byShow, r.showTypeName);
  }
  const pastGames = new Set<string>();
  for (const r of before) {
    const at = r.startsAt ?? `${r.day} 00:00:00`;
    hours += r.minutes / 60;
    if (r.positionName) count(byPosition, r.positionName);
    if (!first || at < first) first = at;
    if (!last || at > last) last = at;
    // A game is a shift title on a day; a shift with no title is its own.
    const game = r.title ? `${r.day}|${r.title.toLowerCase()}` : `${at}|${pastGames.size}`;
    if (pastGames.has(game)) continue;
    pastGames.add(game);
    const sport = r.title ? sportOf({ title: r.title, sport: null, showTypeName: r.showTypeName || null }) : null;
    if (sport) count(bySport, sport.label);
    if (r.showTypeName) count(byShow, r.showTypeName);
  }
  const sorted = (m: Map<string, number>) =>
    [...m.entries()].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    name: `${person.firstName} ${person.lastName}`,
    department: branding.departmentName ?? "CallTime",
    first,
    last,
    games: games.size + pastGames.size,
    shifts: rows.length + before.length,
    hours: Math.round(hours * 10) / 10,
    positions: sorted(byPosition),
    sports: sorted(bySport).map(({ name, count }) => ({ label: name, count })),
    showTypes: sorted(byShow),
    certifications: certs.filter((c) => !c.expiresOn || c.expiresOn >= day).map((c) => c.name),
    achievements: [...new Set(earned.map((a) => a.name))],
    active: person.active && !person.removedAt,
  };
}

/** The code in someone's Work History check link: their id and a signature, so nobody can guess another person's. */
export const verifyCode = (personId: number) => `${personId}-${shortSignature(`work-history:${personId}`)}`;

/** The person a check link is for, or null when the code isn't one CallTime made. */
export function readVerifyCode(code: string): number | null {
  const m = /^(\d{1,9})-([\w-]{16})$/.exec(code);
  if (!m) return null;
  const want = Buffer.from(shortSignature(`work-history:${m[1]}`));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got) ? Number(m[1]) : null;
}
