import "server-only";

// Matchup Preview (Jake, 2026-10-26): both teams' record, conference record,
// ranking, RPI (or NET), streak, last result and stat leaders, for a game on an
// employee's upcoming shift.
//
// ESPN's public site feeds give the game, records, rankings, schedules and
// leaders; NCAA.com (through the free ncaa-api.henrygd.me) gives the RPI and
// NET. Neither needs a key. Everything is kept 15 minutes (team lists a day,
// ratings 6 hours), and anything that can't be found is left off.

import { isDemo } from "@/lib/demo-mode";
import { sportOf, type SportDef } from "@/lib/matchup-sports";
import { matchupSchool } from "@/lib/settings";
import { localOf } from "@/lib/time";

const ESPN = process.env.ESPN_API_BASE ?? "https://site.api.espn.com/apis/site/v2/sports";
const NCAA = process.env.NCAA_API_BASE ?? "https://ncaa-api.henrygd.me";

export type LastGame = { result: "W" | "L" | "T"; score: string; opponent: string; atVs: "vs" | "at"; day: string };
export type Leader = { category: string; name: string; value: string };
export type TeamSide = {
  name: string;
  logo: string | null;
  home: boolean;
  record: string | null;
  confRecord: string | null;
  rank: number | null;
  rating: { label: string; rank: number } | null;
  streak: string | null;
  lastGame: LastGame | null;
  leaders: Leader[];
};
export type Matchup = {
  sport: string;
  startsAt: string | null;
  venue: string | null;
  neutral: boolean;
  us: TeamSide;
  them: TeamSide;
  sample?: boolean;
};
export type MatchupResult = { matchup?: Matchup; error?: string };

/* eslint-disable @typescript-eslint/no-explicit-any -- these are other sites' feeds, read defensively */
type Json = any;

const cache = new Map<string, { at: number; value: Promise<Json | null> }>();
/** A JSON feed, kept `seconds`; null when it can't be reached. */
function get(url: string, seconds: number): Promise<Json | null> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < seconds * 1000) return hit.value;
  const value = fetch(url, { headers: { Accept: "application/json" }, next: { revalidate: seconds }, signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : null))
    .catch((e) => {
      console.error("Matchup Preview:", url, e instanceof Error ? e.message : e);
      return null;
    });
  if (cache.size > 500) cache.clear();
  cache.set(url, { at: Date.now(), value });
  // A miss is tried again after a minute, not kept as long as a good answer.
  value.then((v) => v === null && cache.set(url, { at: Date.now() - (seconds - 60) * 1000, value }));
  return value;
}

/** "Ole Miss" and "ole-miss" alike. */
export const plain = (s: string | null | undefined) =>
  (s ?? "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\bst\.?(?=\s|$)/g, "state")
    .replace(/[^a-z0-9]+/g, "");

/** The school's team id in one sport (ESPN numbers soccer teams apart from the rest). */
async function teamIdFor(sport: SportDef, school: string): Promise<string | null> {
  const list = await get(`${ESPN}/${sport.espn}/teams?limit=1000`, 86_400);
  const teams: Json[] = (list?.sports?.[0]?.leagues?.[0]?.teams ?? []).map((t: Json) => t.team ?? t);
  const want = plain(school);
  const hit =
    teams.find((t) => [t.location, t.shortDisplayName, t.nickname].some((n) => plain(n) === want)) ??
    teams.find((t) => plain(t.displayName) === want || plain(t.abbreviation) === want) ??
    teams.find((t) => plain(t.displayName).startsWith(want));
  return hit ? String(hit.id) : null;
}

const day = (iso: string) => localOf(Date.parse(iso)).slice(0, 10);
const competitorsOf = (e: Json): Json[] => e?.competitions?.[0]?.competitors ?? [];
const scoreOf = (c: Json): number | null => {
  const s = c?.score;
  const n = typeof s === "object" && s ? (s.value ?? Number(s.displayValue)) : Number(s);
  return s === undefined || s === null || s === "" || !Number.isFinite(n) ? null : n;
};
const completed = (e: Json) => !!(e?.competitions?.[0]?.status?.type?.completed ?? e?.status?.type?.completed);

/** A team's games this season (regular season and postseason both), oldest first. */
async function scheduleOf(sport: SportDef, teamId: string): Promise<Json[]> {
  const base = `${ESPN}/${sport.espn}/teams/${teamId}/schedule`;
  const feeds = await Promise.all([get(base, 900), get(`${base}?seasontype=2`, 900), get(`${base}?seasontype=3`, 900)]);
  const byId = new Map<string, Json>();
  for (const f of feeds) for (const e of f?.events ?? []) if (e?.id && e?.date) byId.set(String(e.id), e);
  return [...byId.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/** ESPN's game for that school on that day: from its schedule, or else that day's scoreboard. */
async function findGame(sport: SportDef, teamId: string, gameDay: string, schedule: Json[]): Promise<Json | null> {
  const mine = (e: Json) => day(e.date) === gameDay && competitorsOf(e).some((c) => String(c.id ?? c.team?.id) === teamId);
  const fromSchedule = schedule.filter(mine);
  if (fromSchedule.length) return fromSchedule[0];
  const ymd = gameDay.replaceAll("-", "");
  // ESPN's dates are in UTC, so a night game can be on the next day's scoreboard.
  const next = localOf(Date.parse(`${gameDay}T12:00:00Z`) + 86_400_000)
    .slice(0, 10)
    .replaceAll("-", "");
  for (const d of [ymd, next]) {
    const board = await get(`${ESPN}/${sport.espn}/scoreboard?dates=${d}&limit=500${sport.groups ? `&groups=${sport.groups}` : ""}`, 900);
    const hit = (board?.events ?? []).find(mine);
    if (hit) return hit;
  }
  return null;
}

/** "Won 3", "Lost 1", "Tied 2", from the team's finished games before this one. */
export function streakOf(results: ("W" | "L" | "T")[]): string | null {
  if (!results.length) return null;
  const last = results[results.length - 1];
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
  return `${{ W: "Won", L: "Lost", T: "Tied" }[last]} ${n}`;
}

/** Results from a team's schedule, before the game being previewed. */
function finishedGames(schedule: Json[], teamId: string, beforeIso: string) {
  return schedule
    .filter((e) => completed(e) && Date.parse(e.date) < Date.parse(beforeIso))
    .flatMap((e) => {
      const cs = competitorsOf(e);
      const us = cs.find((c) => String(c.id ?? c.team?.id) === teamId);
      const them = cs.find((c) => c !== us);
      const a = scoreOf(us);
      const b = scoreOf(them);
      if (!us || !them || a === null || b === null) return [];
      const result: LastGame["result"] = us.winner === true || a > b ? "W" : them.winner === true || b > a ? "L" : "T";
      return [
        {
          result,
          score: `${Math.max(a, b)}–${Math.min(a, b)}`,
          opponent: them.team?.shortDisplayName ?? them.team?.location ?? them.team?.displayName ?? "",
          atVs: (us.homeAway === "away" ? "at" : "vs") as LastGame["atVs"],
          day: day(e.date),
          opponentId: String(them.id ?? them.team?.id),
        },
      ];
    });
}

/** Every row of an NCAA.com ranking (it comes in pages). */
async function ratingRows(path: string): Promise<Json[]> {
  const first = await get(`${NCAA}/rankings/${path}`, 21_600);
  if (!first?.data?.length) return [];
  const pages = Math.min(Number(first.pages) || 1, 10);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => get(`${NCAA}/rankings/${path}?page=${i + 2}`, 21_600)));
  return [first, ...rest].flatMap((p) => p?.data ?? []);
}

const tally = (results: LastGame["result"][]) => {
  const n = (r: LastGame["result"]) => results.filter((x) => x === r).length;
  return n("T") ? `${n("W")}-${n("L")}-${n("T")}` : `${n("W")}-${n("L")}`;
};

/**
 * Conference record from the team's results against the conference in the game's standings (volleyball and
 * soccer feeds don't give one, Jake 2026-10-26: shown only once there's a conference game).
 */
function confFromStandings(summary: Json, teamId: string, games: ReturnType<typeof finishedGames>): string | null {
  for (const g of summary?.standings?.groups ?? []) {
    const ids = new Set<string>((g.standings?.entries ?? []).map((e: Json) => String(e.id)));
    if (!ids.has(teamId)) continue;
    const results = games.filter((x) => ids.has(x.opponentId)).map((x) => x.result);
    return results.length ? tally(results) : null;
  }
  return null;
}

const gamesIn = (record: string | null) =>
  (record ?? "")
    .split(/[-–]/)
    .map(Number)
    .filter(Number.isFinite)
    .reduce((a, b) => a + b, 0);

/**
 * The team's RPI or NET. Only once this season's ranking is out: NCAA.com keeps
 * last season's final one up until then, so its record has to match the team's.
 */
async function ratingOf(sport: SportDef, names: string[], record: string | null): Promise<TeamSide["rating"]> {
  const played = gamesIn(record);
  if (!sport.ratings || !played) return null;
  for (const r of sport.ratings) {
    const rows = await ratingRows(r.path);
    if (!rows.length) continue;
    const want = names.map(plain).filter(Boolean);
    const row = rows.find((x) => want.includes(plain(x.School ?? x.school ?? x.Team)));
    if (!row) return null;
    const rank = parseInt(row.Rank ?? row.rank, 10);
    if (!Number.isFinite(rank) || Math.abs(gamesIn(row.Record ?? row.record) - played) > 4) return null;
    return { label: r.label, rank };
  }
  return null;
}

const recordOf = (records: Json[] | undefined, ...types: string[]) => {
  const r = (records ?? []).find((x: Json) => types.includes(x.type) || types.includes(x.name));
  return (r?.summary ?? r?.displayValue ?? null) as string | null;
};
const hasGames = (r: string | null) => (r && gamesIn(r) > 0 ? r : null);
const rankOf = (c: Json) => {
  const n = Number(c?.rank ?? c?.curatedRank?.current);
  return Number.isFinite(n) && n > 0 && n <= 25 ? n : null;
};

function leadersOf(summary: Json, teamId: string): Leader[] {
  const team = (summary?.leaders ?? []).find((l: Json) => String(l.team?.id) === teamId);
  return (team?.leaders ?? [])
    .flatMap((cat: Json) => {
      const top = cat.leaders?.[0];
      const name = top?.athlete?.shortName ?? top?.athlete?.displayName;
      return top && name ? [{ category: cat.displayName ?? cat.name, name, value: String(top.displayValue ?? top.mainStat?.value ?? "") }] : [];
    })
    .slice(0, 5);
}

/** The team's most recent result, without the opponent's id. */
function lastOf(games: ReturnType<typeof finishedGames>): LastGame | null {
  const g = games[games.length - 1];
  return g ? { result: g.result, score: g.score, opponent: g.opponent, atVs: g.atVs, day: g.day } : null;
}

/** One side of the matchup. */
async function side(sport: SportDef, game: Json, summary: Json, c: Json, schedule: Json[]): Promise<TeamSide> {
  const id = String(c.id ?? c.team?.id);
  const header = (summary?.header?.competitions?.[0]?.competitors ?? []).find((h: Json) => String(h.id ?? h.team?.id) === id);
  const games = finishedGames(schedule, id, game.date);
  const results = games.map((g) => g.result);
  const record =
    hasGames(recordOf(header?.record, "total", "overall")) ??
    hasGames(recordOf(c.records ?? c.record, "total", "overall")) ??
    (games.length ? tally(results) : null);
  const t = header?.team ?? c.team ?? {};
  return {
    name: t.displayName ?? t.location ?? "",
    logo: t.logos?.[0]?.href ?? t.logo ?? null,
    home: c.homeAway === "home",
    record,
    confRecord:
      hasGames(recordOf(header?.record, "vsconf", "conference")) ??
      hasGames(recordOf(c.records ?? c.record, "vsconf", "conference")) ??
      confFromStandings(summary, id, games),
    rank: rankOf(header) ?? rankOf(c),
    rating: await ratingOf(sport, [t.location, t.shortDisplayName, t.nickname], record).catch(() => null),
    streak: streakOf(results),
    lastGame: lastOf(games),
    leaders: leadersOf(summary, id),
  };
}

/** The preview for a game on the schedule, or why there isn't one. */
export async function loadMatchup(game: {
  title: string;
  sport: string | null;
  showTypeName: string | null;
  startsAt: string;
}): Promise<MatchupResult> {
  const sport = sportOf(game);
  if (!sport) return { error: "There's no matchup preview for this kind of game." };
  // The demo's games are at a made-up "University".
  if (isDemo()) return { matchup: sampleMatchup(sport, "University", game.title, game.startsAt) };
  const school = await matchupSchool();
  const ourId = await teamIdFor(sport, school);
  if (!ourId) return { error: `Couldn't find ${school} ${sport.label.toLowerCase()} on ESPN. Try again in a few minutes.` };
  const ourSchedule = await scheduleOf(sport, ourId);
  const found = await findGame(sport, ourId, game.startsAt.slice(0, 10), ourSchedule);
  if (!found) return { error: `ESPN doesn't list a ${sport.label.toLowerCase()} game for ${school} that day yet.` };
  const cs = competitorsOf(found);
  const us = cs.find((c) => String(c.id ?? c.team?.id) === ourId)!;
  const them = cs.find((c) => c !== us);
  if (!them) return { error: "ESPN hasn't named the opponent for this game yet." };
  const theirId = String(them.id ?? them.team?.id);
  const [summary, theirSchedule] = await Promise.all([get(`${ESPN}/${sport.espn}/summary?event=${found.id}`, 900), scheduleOf(sport, theirId)]);
  const competition = found.competitions?.[0] ?? {};
  const [ours, theirs] = await Promise.all([side(sport, found, summary, us, ourSchedule), side(sport, found, summary, them, theirSchedule)]);
  return {
    matchup: {
      sport: sport.label,
      startsAt: found.date ? localOf(Date.parse(found.date)) : null,
      venue: competition.venue?.fullName ?? null,
      neutral: !!competition.neutralSite,
      us: ours,
      them: theirs,
    },
  };
}

const SAMPLE_SCORES: Record<string, [string, string]> = {
  football: ["31–17", "27–20"],
  mbb: ["78–71", "69–64"],
  wbb: ["74–62", "70–66"],
  baseball: ["6–4", "5–3"],
  softball: ["4–1", "3–2"],
  volleyball: ["3–1", "3–2"],
};

/** The demo site's games are made up, so its previews are too (and say so). */
function sampleMatchup(sport: SportDef, school: string, title: string, startsAt: string): Matchup {
  const opponent =
    title
      .replace(/^.*?\b(vs\.?|at|@|v\.?)\s+/i, "")
      .replace(/\s*\(.*$/, "")
      .trim() || "Opponent";
  const seed = [...title].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7);
  const pick = <T>(xs: T[], n: number) => xs[(seed + n) % xs.length];
  const leaders: Record<string, [string, string][]> = {
    football: [
      ["Passing Yards", "1,842 YDS, 14 TD"],
      ["Rushing Yards", "611 YDS, 6 TD"],
      ["Receiving Yards", "498 YDS, 4 TD"],
    ],
    mbb: [
      ["Points", "17.4 PPG"],
      ["Rebounds", "8.1 RPG"],
      ["Assists", "5.2 APG"],
    ],
    wbb: [
      ["Points", "16.8 PPG"],
      ["Rebounds", "9.0 RPG"],
      ["Assists", "4.6 APG"],
    ],
    baseball: [
      ["Batting Average", ".341"],
      ["Home Runs", "11 HR"],
      ["ERA", "2.48 ERA"],
    ],
    softball: [
      ["Batting Average", ".372"],
      ["Home Runs", "9 HR"],
      ["ERA", "1.86 ERA"],
    ],
    volleyball: [
      ["Kills", "4.1 K/S"],
      ["Assists", "10.3 A/S"],
      ["Digs", "4.4 D/S"],
    ],
  };
  const names = ["J. Carter", "M. Lewis", "A. Brooks", "T. Reed", "K. Hayes", "D. Price"];
  const team = (n: number, name: string, home: boolean): TeamSide => {
    const w = 3 + ((seed + n * 5) % 6);
    const l = (seed + n * 3) % 4;
    return {
      name,
      logo: null,
      home,
      record: `${w}-${l}`,
      confRecord: `${Math.min(w, 2 + (n % 2))}-${Math.min(l, 1)}`,
      rank: n === 0 && seed % 3 === 0 ? 12 + (seed % 10) : null,
      rating: sport.ratings ? { label: sport.ratings[0].label, rank: 15 + ((seed + n * 17) % 60) } : null,
      streak: pick(["Won 3", "Won 1", "Lost 1", "Won 2"], n),
      lastGame: {
        result: n ? "L" : "W",
        score: (SAMPLE_SCORES[sport.key] ?? ["2–1", "1–0"])[n],
        opponent: pick(["Georgia", "LSU", "Kentucky", "Ole Miss"], n),
        atVs: n ? "at" : "vs",
        day: "",
      },
      leaders: (
        leaders[sport.key] ?? [
          ["Goals", "7 G"],
          ["Assists", "5 A"],
          ["Saves", "41 SV"],
        ]
      ).map(([category, value], i) => ({ category, name: names[(seed + n + i) % names.length], value })),
    };
  };
  return { sport: sport.label, startsAt, venue: null, neutral: false, us: team(0, school, true), them: team(1, opponent, false), sample: true };
}

/** ESPN's name for a school (from its men's basketball teams, which cover all of Division I); null when it isn't found, undefined when ESPN can't be reached. */
export async function espnSchoolName(school: string): Promise<string | null | undefined> {
  const sport = sportOf({ title: "basketball" })!;
  const list = await get(`${ESPN}/${sport.espn}/teams?limit=1000`, 86_400);
  if (!list) return undefined;
  const id = await teamIdFor(sport, school);
  const teams: Json[] = (list.sports?.[0]?.leagues?.[0]?.teams ?? []).map((t: Json) => t.team ?? t);
  return teams.find((t) => String(t.id) === id)?.displayName ?? null;
}
