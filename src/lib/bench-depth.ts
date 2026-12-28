import "server-only";
import { eligibleByPosition, listEvents, listPeople, listPositions, listShowTypesWithPositions } from "@/lib/data";
import type { PersonWithPositions } from "@/lib/data";
import { isStaffShiftType } from "@/lib/positions";
import { addDays, dayKey, nowLocal } from "@/lib/time";

/**
 * Bench Depth (Dec 27 list, Jake): a reference for Full-Time Staff, not a scheduling tool. For each position, how many people
 * are trained, which ones, and how many are free for each of the next games. A position is thin below THIN_BELOW trained.
 * "Free" means no conflict on file (no day off, unavailable time or overlapping shift), the same test the crew picker uses.
 */
export const THIN_BELOW = 5;
export const BENCH_GAMES = 5;
/** How far ahead to look for the next games. */
const LOOKAHEAD_DAYS = 120;
const MAX_SUGGESTIONS = 4;

export type BenchPerson = { id: number; name: string };
export type BenchRow = {
  positionId: number;
  name: string;
  trained: BenchPerson[];
  thin: boolean;
  /** Per game, in order: people free for it, or null when the game doesn't use this position. */
  free: (number | null)[];
  /** People trained on a related position (one that shares a show type) who aren't trained on this one. */
  suggestions: BenchPerson[];
};
export type BenchGame = { id: number; title: string; callTime: string };

/**
 * Who could cross-train into a thin position: trained on a related position, not on this one, and not graduating
 * before the games shown are over. More related positions first, then name. No availability ranking (Jake: reference only).
 */
export function crossTrainFor(
  positionId: number,
  related: Set<number>,
  roster: Pick<PersonWithPositions, "id" | "name" | "positionIds" | "graduationDate">[],
  lastGameDay: string,
): BenchPerson[] {
  return roster
    .filter((p) => !p.positionIds.includes(positionId) && !(p.graduationDate && p.graduationDate.slice(0, 7) <= lastGameDay.slice(0, 7)))
    .map((p) => ({ p, shared: p.positionIds.filter((id) => related.has(id)).length }))
    .filter((x) => x.shared > 0)
    .sort((a, b) => b.shared - a.shared || a.p.name.localeCompare(b.p.name))
    .slice(0, MAX_SUGGESTIONS)
    .map((x) => ({ id: x.p.id, name: x.p.name }));
}

export async function benchDepth(from: string): Promise<{ games: BenchGame[]; rows: BenchRow[] }> {
  const [roster, allPositions, showTypes, events] = await Promise.all([
    listPeople(),
    listPositions(),
    listShowTypesWithPositions(),
    listEvents(from, addDays(from, LOOKAHEAD_DAYS)),
  ]);
  const typeOf = new Map(showTypes.map((t) => [t.id, t]));
  // Trainings and clock-in shifts aren't games.
  const games = events
    .filter((e) => {
      const t = e.showTypeId != null ? typeOf.get(e.showTypeId) : undefined;
      return !isStaffShiftType(t) && e.callTime >= nowLocal();
    })
    .slice(0, BENCH_GAMES);
  const eligibles = await Promise.all(games.map((g) => eligibleByPosition(g, roster)));

  // Positions the department's game show types use, and which positions share a show type.
  const gameTypes = showTypes.filter((t) => !isStaffShiftType(t));
  const groups = gameTypes.map((t) => new Set([...t.positions.map((p) => p.positionId), ...t.sports.flatMap((s) => s.positions.map((p) => p.positionId))]));
  const used = new Set(groups.flatMap((g) => [...g]));
  const lastDay = games.length ? dayKey(games[games.length - 1].callTime) : from;

  const rows = allPositions
    .filter((p) => used.has(p.id))
    .map((p): BenchRow => {
      const trained = roster
        .filter((x) => x.positionIds.includes(p.id))
        .map((x) => ({ id: x.id, name: x.name }))
        .sort((a, b) => a.name.localeCompare(b.name));
      const thin = trained.length < THIN_BELOW;
      const related = new Set<number>();
      for (const g of groups) if (g.has(p.id)) for (const id of g) if (id !== p.id) related.add(id);
      return {
        positionId: p.id,
        name: p.name,
        trained,
        thin,
        free: games.map((g, i) => (g.shifts.some((s) => s.positionId === p.id) ? (eligibles[i][p.id] ?? []).length : null)),
        suggestions: thin ? crossTrainFor(p.id, related, roster, lastDay) : [],
      };
    });
  // Thinnest first, then in the department's position order.
  const order = new Map(rows.map((r, i) => [r.positionId, i]));
  rows.sort((a, b) => a.trained.length - b.trained.length || order.get(a.positionId)! - order.get(b.positionId)!);
  return { games: games.map((g) => ({ id: g.id, title: g.title, callTime: g.callTime })), rows };
}
