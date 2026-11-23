import { parseLine, toLocal, unfold, unescape, type Prop } from "@/lib/class-import";
import { GAME_COLUMNS, parseTime, type GameProblem } from "@/lib/game-import";
import { parseDay, type Cell } from "@/lib/staff-import";
import { addDays } from "@/lib/time";

// Season Templates (Jake, 2026-11-20): a season comes in from a file of just dates, opponents and start times,
// the way athletics sites publish a schedule, or from the sport's calendar file (.ics). The template fills in the
// rest: show types, sport, how each game is named, crew call before the start, length, venue and network. The
// rows are turned into the Games Only import's columns, so the same checks run and the same games come out.
// Nothing here is server-only, so the tests share it.

export type SeasonTemplate = {
  name: string;
  showTypeName: string;
  showTypeName2: string | null;
  sport: string;
  gamePrefix: string;
  /** Minutes before the start. */
  callBefore: number;
  /** Minutes from the start to the end. */
  length: number;
  venue: string;
  outlet: string;
  homeOnly: boolean;
};

/** Longest crew call before the start and longest game, in minutes, so every game ends within a day of its call. */
export const MAX_CALL_BEFORE = 8 * 60;
export const MAX_LENGTH = 12 * 60;

export const SEASON_COLUMNS = [
  { key: "date", header: "Date", aliases: ["day", "game date"] },
  { key: "opponent", header: "Opponent", aliases: ["game", "title", "event", "matchup", "name", "game name", "summary", "team"] },
  { key: "time", header: "Time", aliases: ["start", "start time", "first pitch", "kickoff", "tip", "tipoff", "game time", "on air", "time ct"] },
  { key: "homeAway", header: "Home/Away", aliases: ["h/a", "ha", "home or away", "home away", "site", "location type", "home/away/neutral"] },
  { key: "venue", header: "Venue", aliases: ["location", "place", "facility", "stadium", "arena"] },
  { key: "outlet", header: "Network", aliases: ["outlet", "tv", "stream", "broadcast", "channel", "tv/stream", "watch"] },
  { key: "call", header: "Call time", aliases: ["call", "crew call", "calltime"] },
  { key: "end", header: "End", aliases: ["end time", "ends", "finish"] },
  { key: "notes", header: "Notes", aliases: ["note", "comments", "details"] },
] as const;
type Key = (typeof SEASON_COLUMNS)[number]["key"];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER = new Map<string, Key>(SEASON_COLUMNS.flatMap((c) => [c.header, ...c.aliases].map((h) => [squash(h), c.key] as [string, Key])));
const pad = (n: number) => String(n).padStart(2, "0");
const hhmm = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

/**
 * The opponent and whether it's away, from "Florida", "vs. Florida", "at Florida", "@ Florida",
 * "Baseball vs Florida" or "Auburn Tigers at Florida Gators". A score or result at the end is dropped.
 */
export function splitMatchup(raw: string): { opponent: string; away: boolean | null } {
  let s = raw
    .replace(/\s+/g, " ")
    .replace(/\s+[WLT],?\s*\d+\s*-\s*\d+.*$/i, "")
    .trim();
  s = s.replace(/^\*+|\*+$/g, "").trim();
  const m = s.match(/^(.*?)(?:^|\s)(vs\.?|v\.?|versus|at|@)\s+(.+)$/i);
  if (!m) return { opponent: s, away: null };
  const word = m[2].toLowerCase();
  return { opponent: m[3].trim(), away: word === "at" || word === "@" };
}

/** Home (false), away or neutral (true), or not said (null), from a Home/Away cell. */
function awayFrom(v: string | null): boolean | null {
  const s = (v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (/^(h|home|vs\.?)$/.test(s)) return false;
  if (/^(a|away|road|@|at|n|neutral|neutral site)$/.test(s)) return true;
  return null;
}

/** A date from "10/17/2026", "Oct 17, 2026", "Sat, Oct 17", "Saturday, October 17, 2026" or "Oct. 17 (Sat)". A date with no year is the next one on or after two months ago. */
export function parseSeasonDay(v: Cell | undefined, today: string): string | null | undefined {
  const day = parseDay(v);
  if (day !== null || typeof v !== "string") return day;
  const s = v
    .replace(/\((mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\)/gi, "")
    .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const full = parseDay(s);
  if (full !== null) return full;
  const m = s.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?$/i) ?? s.match(/^(\d{1,2})[/.-](\d{1,2})$/);
  if (!m) return null;
  const year = Number(today.slice(0, 4));
  const at = (y: number) => parseDay(/^\d/.test(m[1]) ? `${m[1]}/${m[2]}/${y}` : `${m[1]} ${m[2]}, ${y}`);
  const first = at(year);
  if (!first) return null;
  return first < addDays(today, -60) ? at(year + 1) : first;
}

/** A start time as HH:MM in Central time from "7:00 PM", "7 p.m. CT" or "6:30 PM ET". TBA comes back as "tba". */
export function parseStartTime(v: Cell | undefined): string | "tba" | null | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (/^(tba|tbd|tbc|all day|--|-)$/.test(s) || /\b(tba|tbd)\b/.test(s)) return "tba";
    const zone = s.match(/\s*\b(ct|cst|cdt|central|et|est|edt|eastern|mt|mst|mdt|mountain|pt|pst|pdt|pacific)\.?$/);
    const shift = !zone ? 0 : /^(e)/.test(zone[1]) ? -60 : /^(m)/.test(zone[1]) ? 60 : /^(p)/.test(zone[1]) ? 120 : 0;
    const t = parseTime(zone ? s.slice(0, zone.index).trim() : s);
    if (!t) return t;
    const minutes = (((Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + shift) % 1440) + 1440) % 1440;
    return hhmm(minutes);
  }
  return parseTime(v);
}

/** A sport's calendar file (.ics) as rows with Date, Opponent, Time, Venue and Notes, the first row being the headers. */
export function calendarToGrid(ics: string, deptZone: string): Cell[][] {
  const grid: Cell[][] = [["Date", "Opponent", "Time", "Venue", "Notes"]];
  let current: Map<string, Prop> | null = null;
  for (const line of unfold(ics)) {
    if (line === "BEGIN:VEVENT") current = new Map();
    else if (line === "END:VEVENT") {
      const ev = current;
      current = null;
      if (!ev || ev.get("STATUS")?.value.toUpperCase() === "CANCELLED" || ev.has("RECURRENCE-ID")) continue;
      const start = ev.get("DTSTART");
      if (!start) continue;
      const local = toLocal(start, deptZone);
      const day =
        local?.slice(0, 10) ??
        (/^\d{8}/.test(start.value) ? `${start.value.slice(0, 4)}-${start.value.slice(4, 6)}-${start.value.slice(6, 8)}` : null);
      if (!day) continue;
      const summary = unescape(ev.get("SUMMARY")?.value ?? "");
      if (!summary) continue;
      grid.push([day, summary, local ? local.slice(11, 16) : "TBA", unescape(ev.get("LOCATION")?.value ?? ""), ""]);
    } else if (current) {
      const parsed = parseLine(line);
      if (parsed && !current.has(parsed[0])) current.set(parsed[0], parsed[1]);
    }
  }
  return grid;
}

/**
 * Turns a season file's rows into the Games Only import's rows (same line numbers, so the check's "Row n" still
 * points at the file), using the template for whatever the file leaves out. Away and neutral games are left out
 * when the template says home games only; rows with no start time yet come back as problems.
 */
export function applySeasonTemplate(
  grid: Cell[][],
  template: SeasonTemplate,
  today: string,
): { grid: Cell[][]; problems: GameProblem[]; skipped: GameProblem[] } | { error: string } {
  const headerAt = grid.findIndex((r) => {
    const keys = r.map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
    return keys.includes("date") && keys.includes("opponent");
  });
  if (headerAt === -1) return { error: "No header row found. The first row should name the columns, like Date, Opponent and Time." };
  const keys = grid[headerAt].map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
  if (!keys.includes("time") && !keys.includes("call")) return { error: "The file needs a Time column with each game's start time." };

  const out: Cell[][] = grid.map(() => []);
  out[headerAt] = GAME_COLUMNS.map((c) => c.header);
  const problems: GameProblem[] = [];
  const skipped: GameProblem[] = [];
  const prefix = (template.gamePrefix || (template.sport ? `${template.sport} vs.` : "")).trim();
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells: Partial<Record<Key, Cell>> = {};
    grid[i].forEach((c, j) => {
      const k = keys[j];
      if (k && !(typeof c === "string" && !c.trim())) cells[k] ??= typeof c === "string" ? c.trim() : c;
    });
    if (!Object.keys(cells).length) continue;
    const line = i + 1;
    const text = (k: Key) => (typeof cells[k] === "string" ? (cells[k] as string) : null);
    const raw = text("opponent");
    const { opponent, away: awayInName } = splitMatchup(raw ?? "");
    const name = opponent || "(no opponent)";
    if (!opponent) {
      problems.push({ line, name, message: "Needs the opponent." });
      continue;
    }
    const venueCell = text("venue");
    const away = awayFrom(text("homeAway")) ?? awayFrom(venueCell) ?? awayInName;
    if (template.homeOnly && away) {
      skipped.push({ line, name: raw ?? opponent, message: "Away or neutral-site game; the template imports home games only." });
      continue;
    }
    const day = parseSeasonDay(cells.date, today);
    if (!day) {
      problems.push({
        line,
        name,
        message: day === undefined ? "Needs a date." : `Couldn't read the date "${String(cells.date)}". Use a date like 10/17/2026.`,
      });
      continue;
    }
    const start = parseStartTime(cells.time);
    const call = parseTime(cells.call);
    const end = parseTime(cells.end);
    if (start === "tba" && !call) {
      problems.push({ line, name, message: "The start time is TBA. Import the file again once it's set." });
      continue;
    }
    if (start === null || call === null || end === null) {
      const which = start === null ? "time" : call === null ? "call" : "end";
      problems.push({
        line,
        name,
        message: `Couldn't read the ${which === "time" ? "start" : which} time "${String(cells[which])}". Use a time like 6:00 PM.`,
      });
      continue;
    }
    const startAt = start && start !== "tba" ? start : null;
    if (!startAt && !call) {
      problems.push({ line, name, message: "Needs a start time." });
      continue;
    }
    // The call and end come from the start unless the file gives them. A call before midnight is the day before.
    const startMin = startAt ? Number(startAt.slice(0, 2)) * 60 + Number(startAt.slice(3)) : null;
    let callDay = day;
    let callTime = call ?? null;
    if (!callTime && startMin != null) {
      const at = startMin - template.callBefore;
      if (at < 0) callDay = addDays(day, -1);
      callTime = hhmm(((at % 1440) + 1440) % 1440);
    }
    const endTime = end ?? (startMin != null ? hhmm((startMin + template.length) % 1440) : null);
    if (!endTime) {
      problems.push({ line, name, message: "Needs a start time or an End column." });
      continue;
    }
    const row: Partial<Record<(typeof GAME_COLUMNS)[number]["key"], string>> = {
      date: callDay,
      title: [away ? prefix.replace(/\b(vs\.?|versus)$/i, "at") : prefix, opponent].filter(Boolean).join(" "),
      showType: template.showTypeName,
      showType2: template.showTypeName2 ?? "",
      call: callTime!,
      onAir: startAt ?? "",
      end: endTime,
      // The template's venue wins: athletics files list a city ("Auburn, Ala.") or "Home" there.
      venue: template.venue || (venueCell && awayFrom(venueCell) == null ? venueCell : ""),
      sport: template.sport,
      outlet: text("outlet") ?? template.outlet,
      notes: text("notes") ?? "",
    };
    out[i] = GAME_COLUMNS.map((c) => row[c.key] ?? "");
  }
  return { grid: out, problems, skipped };
}
