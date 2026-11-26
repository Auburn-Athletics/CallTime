// Show Levels (Jake, 2026-11-26): a linear show is Level 1, 2 or 3, and each level takes positions away from the
// crew. Level 1 takes away Director, Producer, AD, Stage Manager and AP; Level 2 just Director and Stage Manager;
// Level 3 just Stage Manager. Which positions each level takes away is set per show type on Staff › Show Types.
// Pure, so the New Game form and the server work out the same crew.

/** One show type's levels: `levels[0]` is the position ids Level 1 takes away, and so on. */
export type ShowLevels = { levels: number[][]; defaultLevel: number };
/** Every show type's levels, by show type id. A show type missing here (or with no levels) has no level picker. */
export type ShowLevelMap = Record<number, ShowLevels>;

export const MAX_LEVELS = 5;

/** Jake's starting levels for linear show types, by position name. */
const STARTING_LEVELS = [["Director", "Producer", "AD", "Stage Manager", "AP"], ["Director", "Stage Manager"], ["Stage Manager"]];
/** The starting level for new games: the one that takes the least away. */
const STARTING_DEFAULT = 3;
/** Other names the same positions go by. */
const ALSO_CALLED: Record<string, string[]> = {
  ad: ["assistant director"],
  ap: ["associate producer"],
};

const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The starting levels, for each show type with "linear" in its name, matched to this department's positions by name. */
export function defaultShowLevels(showTypes: { id: number; name: string }[], positions: { id: number; name: string }[]): ShowLevelMap {
  const idOf = (name: string) => {
    const want = [nameKey(name), ...(ALSO_CALLED[nameKey(name)] ?? [])];
    return positions.find((p) => want.includes(nameKey(p.name)))?.id;
  };
  const levels = STARTING_LEVELS.map((names) => names.map(idOf).filter((id): id is number => id != null));
  const map: ShowLevelMap = {};
  for (const t of showTypes) if (/linear/i.test(t.name)) map[t.id] = { levels: levels.map((l) => [...l]), defaultLevel: STARTING_DEFAULT };
  return map;
}

/** Saved levels as read back: anything malformed is dropped, ids are whole numbers, and the default is a real level. */
export function cleanShowLevels(raw: unknown): ShowLevelMap {
  const map: ShowLevelMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return map;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const showTypeId = Number(key);
    if (!Number.isInteger(showTypeId) || showTypeId <= 0 || !value || typeof value !== "object") continue;
    const v = value as { levels?: unknown; defaultLevel?: unknown };
    const levels = (Array.isArray(v.levels) ? v.levels : [])
      .slice(0, MAX_LEVELS)
      .map((l) => [...new Set((Array.isArray(l) ? l : []).map(Number).filter((id) => Number.isInteger(id) && id > 0))]);
    map[showTypeId] = { levels, defaultLevel: fitLevel(Number(v.defaultLevel), levels.length) };
  }
  return map;
}

/** A level that exists: out-of-range picks become the highest level. */
const fitLevel = (level: number, count: number) => (Number.isInteger(level) && level >= 1 && level <= count ? level : count);

/** A show type's levels, or null when it has none. */
export function levelsOf(map: ShowLevelMap, showTypeId: number | null | undefined): ShowLevels | null {
  const l = showTypeId == null ? undefined : map[showTypeId];
  return l && l.levels.length ? l : null;
}

/** The position ids a level takes away on a show type; none when the show type has no levels or no level is set. */
export function takenAway(map: ShowLevelMap, showTypeId: number | null | undefined, level: number | null | undefined): Set<number> {
  const l = levelsOf(map, showTypeId);
  if (!l || level == null) return new Set();
  return new Set(l.levels[level - 1] ?? []);
}

/** A level picked on a form: a whole number the show type has, or null (no levels, or nothing sent). */
export function pickedLevel(map: ShowLevelMap, showTypeId: number | null | undefined, raw: unknown): number | null {
  const l = levelsOf(map, showTypeId);
  if (!l) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= l.levels.length ? n : null;
}

type GameShift = { id: number; positionId: number; positionName: string; personId: number | null; personName: string | null };

/**
 * What changing a game's level does to its crew. Positions the new level takes away come off the game, and
 * positions the old level took away (and the new one doesn't) come back with the show type's usual count. A game
 * with no level yet had nothing taken away. When someone is on a spot that would come off, nothing changes:
 * `blocked` lists them, to be unassigned first, so nobody is quietly taken off a game.
 */
export function levelChange(
  shifts: GameShift[],
  usual: { positionId: number; count: number }[],
  was: Set<number>,
  next: Set<number>,
): { remove: number[]; add: { positionId: number; count: number }[]; blocked: { personName: string; positionName: string }[] } {
  const going = shifts.filter((s) => next.has(s.positionId));
  const blocked = going.filter((s) => s.personId != null).map((s) => ({ personName: s.personName ?? "Someone", positionName: s.positionName }));
  const on = new Set(shifts.map((s) => s.positionId));
  const add = usual.filter((u) => was.has(u.positionId) && !next.has(u.positionId) && !on.has(u.positionId));
  return { remove: blocked.length ? [] : going.map((s) => s.id), add: blocked.length ? [] : add, blocked };
}
