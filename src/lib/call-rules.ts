// Call Time Rules (Jake, 2026-11-24): each crew member's call time comes from the game time, e.g. digital broadcast
// crews call 3 hours before, linear broadcast 5 hours, Stage Manager, TOC and Logger always 2 hours. Rules are set on
// Admin settings › Scheduling › Call Times. They only set the starting call times: a scheduler can still change any
// shift's times afterwards. Pure, so the New Game form can show the same call times the server will save.

import { addMinutes } from "@/lib/time";

export type CallRule = {
  /** Show types it covers; empty is every show type. */
  showTypeIds: number[];
  /** Sports it covers (as saved on games); empty is every sport, and games with no sport. */
  sports: string[];
  /** Positions it covers; empty is everyone else on the crew. */
  positionIds: number[];
  /** Only games starting at one of these times ("HH:MM", 24-hour); empty is any game time. */
  gameTimes: string[];
  /** How long before the game time the call is. */
  minutes: number;
};

export type CallRules = { on: boolean; rules: CallRule[] };

/** The longest call a rule can set: 12 hours before the game. */
export const MAX_CALL_MINUTES = 12 * 60;
export const MAX_CALL_RULES = 100;

/** Sport names compared loosely: "Men's Basketball" = "mens basketball", "Swimming & Diving" = "Swimming and Diving". */
export const sportKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * When more than one rule fits, the most specific wins: one naming positions beats one naming a game time, which
 * beats one naming sports, which beats one naming only show types. Equal rules: the first in the list.
 */
export const ruleWeight = (r: CallRule) =>
  (r.positionIds.length ? 8 : 0) + (r.gameTimes.length ? 4 : 0) + (r.sports.length ? 2 : 0) + (r.showTypeIds.length ? 1 : 0);

export type CallGame = { showTypeId: number | null; sport: string | null; /** Game time, "YYYY-MM-DD HH:MM:SS". */ startsAt: string };

/** The rule that sets this position's call on this game, or null when none fits. */
export function ruleFor(rules: CallRule[], game: CallGame, positionId: number): CallRule | null {
  const time = game.startsAt.slice(11, 16);
  const sport = game.sport ? sportKey(game.sport) : null;
  let best: CallRule | null = null;
  for (const r of rules) {
    if (r.showTypeIds.length && (game.showTypeId == null || !r.showTypeIds.includes(game.showTypeId))) continue;
    if (r.sports.length && (sport == null || !r.sports.some((s) => sportKey(s) === sport))) continue;
    if (r.positionIds.length && !r.positionIds.includes(positionId)) continue;
    if (r.gameTimes.length && !r.gameTimes.includes(time)) continue;
    if (!best || ruleWeight(r) > ruleWeight(best)) best = r;
  }
  return best;
}

/** This position's call time on this game from the rules ("YYYY-MM-DD HH:MM:SS"), or null when no rule fits. */
export function ruleCallTime(rules: CallRule[], game: CallGame, positionId: number): string | null {
  const rule = ruleFor(rules, game, positionId);
  return rule ? minutesBefore(game.startsAt, rule.minutes) : null;
}

/**
 * A wall-clock time this many real minutes earlier: when clocks spring forward or fall back in between, the call time
 * is still that long before the game (an hour different on the clock), not that many hours of clock face.
 */
export const minutesBefore = (local: string, minutes: number) => addMinutes(local, -minutes);

/**
 * Shift start for each position on a new crew, and the crew's call time (the earliest of them). Positions with no
 * rule start at `fallback`, the call time typed on the form or in the file.
 */
export function crewCallTimes(
  rules: CallRule[],
  game: CallGame,
  positionIds: number[],
  fallback: string,
): { callTime: string; startOf: (positionId: number) => string } {
  const starts = new Map(positionIds.map((id) => [id, ruleCallTime(rules, game, id) ?? fallback]));
  const all = [...starts.values()];
  const callTime = all.length ? all.reduce((a, b) => (b < a ? b : a)) : fallback;
  return { callTime, startOf: (id) => starts.get(id) ?? ruleCallTime(rules, game, id) ?? fallback };
}

/** "3 hours", "2½ hours", "90 minutes". */
export function callLength(minutes: number) {
  if (minutes % 60 === 0) return `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;
  if (minutes % 30 === 0 && minutes > 60) return `${Math.floor(minutes / 60)}½ hours`;
  return `${minutes} minutes`;
}

/** "11:00 AM, 11:45am, 13:30" → ["11:00", "11:45", "13:30"]; null when something can't be read. */
export function parseTimes(text: string): string[] | null {
  const out: string[] = [];
  for (const part of text.split(",").map((s) => s.trim().toLowerCase())) {
    if (!part) continue;
    const m = /^(\d{1,2})(?::(\d{2}))?\s*(a|am|p|pm)?$/.exec(part.replace(/\./g, ""));
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (min > 59 || h > 23 || (m[3] && (h < 1 || h > 12))) return null;
    if (m[3]?.startsWith("p") && h < 12) h += 12;
    if (m[3]?.startsWith("a") && h === 12) h = 0;
    out.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return [...new Set(out)];
}

/** "11:45" → "11:45 AM". */
export const time12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Cleans rules read from settings or sent by the form: drops anything malformed. */
export function cleanRules(raw: unknown): CallRule[] {
  if (!Array.isArray(raw)) return [];
  const ints = (v: unknown) =>
    Array.isArray(v) ? [...new Set(v.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200) : ([] as number[]);
  const strings = (v: unknown, ok: (s: string) => boolean) =>
    Array.isArray(v) ? [...new Set(v.map((s) => String(s).trim().slice(0, 40)).filter((s) => s && ok(s)))].slice(0, 50) : ([] as string[]);
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({
      showTypeIds: ints(r.showTypeIds),
      sports: strings(r.sports, () => true),
      positionIds: ints(r.positionIds),
      gameTimes: strings(r.gameTimes, (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)),
      minutes: Math.round(Number(r.minutes)),
    }))
    .filter((r) => Number.isFinite(r.minutes) && r.minutes >= 0 && r.minutes <= MAX_CALL_MINUTES)
    .slice(0, MAX_CALL_RULES);
}

type Named = { id: number; name: string };

/**
 * Jake's rules (2026-11-24), matched to this department's show types and positions by name. A rule whose show
 * types or positions aren't set up here is left out, so it never turns into a rule for everyone.
 */
export function defaultCallRules(showTypes: Named[], positions: Named[]): CallRule[] {
  const shows = (test: (name: string) => boolean) => showTypes.filter((t) => test(t.name.toLowerCase())).map((t) => t.id);
  const pos = (re: RegExp) => positions.filter((p) => re.test(p.name)).map((p) => p.id);
  const football = (n: string) => n.includes("football") && /video|\bvb\b/.test(n);
  const digital = shows((n) => n.includes("digital"));
  const linear = shows((n) => n.includes("linear"));
  const footballVb = shows(football);
  const videoboard = shows((n) => !football(n) && /video|\bvb\b/.test(n));
  const fixed = pos(/stage\s*manager|^\s*toc\b|\blogger\b/i);
  const dak = pos(/\bdak\b/i);
  const replay = pos(/replay/i);
  const rule = (r: Partial<CallRule> & { minutes: number }): CallRule => ({ showTypeIds: [], sports: [], positionIds: [], gameTimes: [], ...r });
  const list: (CallRule | false)[] = [
    digital.length > 0 && rule({ showTypeIds: digital, minutes: 180 }),
    linear.length > 0 && rule({ showTypeIds: linear, minutes: 300 }),
    // "Always" 2 hours: on any show type.
    fixed.length > 0 && rule({ positionIds: fixed, minutes: 120 }),
    videoboard.length > 0 && dak.length > 0 && rule({ showTypeIds: videoboard, positionIds: dak, minutes: 180 }),
    videoboard.length > 0 && rule({ showTypeIds: videoboard, sports: ["Men's Basketball"], minutes: 150 }),
    videoboard.length > 0 && replay.length > 0 && rule({ showTypeIds: videoboard, sports: ["Men's Basketball"], positionIds: replay, minutes: 120 }),
    videoboard.length > 0 && rule({ showTypeIds: videoboard, sports: ["Women's Basketball", "Gymnastics"], minutes: 120 }),
    videoboard.length > 0 &&
      replay.length > 0 &&
      rule({ showTypeIds: videoboard, sports: ["Women's Basketball", "Gymnastics"], positionIds: replay, minutes: 90 }),
    videoboard.length > 0 &&
      rule({ showTypeIds: videoboard, sports: ["Equestrian", "Volleyball", "Baseball", "Softball", "Swimming & Diving"], minutes: 120 }),
    // Football videoboard: the whole crew, DAK operators too, 6 hours out; 5 hours for 11:00 and 11:45 AM games.
    footballVb.length > 0 && rule({ showTypeIds: footballVb, minutes: 360 }),
    footballVb.length > 0 && rule({ showTypeIds: footballVb, gameTimes: ["11:00", "11:45"], minutes: 300 }),
  ];
  return list.filter((r): r is CallRule => !!r);
}
