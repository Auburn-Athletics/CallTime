import { addDays } from "@/lib/time";
import { isTrainingType } from "@/lib/positions";
import { parseDay, type Cell } from "@/lib/staff-import";

// Reading a season's games from a spreadsheet for Schedule › Tools › Import
// games: one game per row with its date, name, show type and times. Headers
// are matched loosely, so an athletics schedule export with a few columns
// renamed works.

export const GAME_COLUMNS = [
  { key: "date", header: "Date", aliases: ["day", "game date"] },
  { key: "title", header: "Game", aliases: ["title", "event", "name", "opponent", "matchup", "game name"] },
  { key: "showType", header: "Show type", aliases: ["show", "showtype", "production", "type"] },
  // A second crew on the same game, like New Game's second show type (Jake, 2026-10-29).
  { key: "showType2", header: "Second Show Type", aliases: ["second show", "show type 2", "showtype2", "2nd show type", "second crew"] },
  { key: "call", header: "Call time", aliases: ["call", "crew call", "calltime"] },
  { key: "onAir", header: "On air", aliases: ["start", "start time", "first pitch", "kickoff", "tip", "tipoff", "air time", "game time", "time"] },
  { key: "end", header: "End", aliases: ["end time", "ends", "finish"] },
  { key: "venue", header: "Venue", aliases: ["location", "place", "facility", "site"] },
  { key: "sport", header: "Sport", aliases: [] },
  { key: "outlet", header: "Network", aliases: ["outlet", "tv", "stream", "broadcast", "channel"] },
  { key: "notes", header: "Notes", aliases: ["note", "comments", "details"] },
  // Show Levels and Show Formats (Jake, 2026-11-26): blank uses the show type's starting level and its usual crew.
  { key: "level", header: "Show Level", aliases: ["level", "linear level"] },
  { key: "format", header: "Show Format", aliases: ["format", "crew format", "crew size"] },
] as const;
type Key = (typeof GAME_COLUMNS)[number]["key"];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER = new Map<string, Key>(GAME_COLUMNS.flatMap((c) => [c.header, ...c.aliases].map((h) => [squash(h), c.key] as [string, Key])));

const pad = (n: number) => String(n).padStart(2, "0");

/** A time as HH:MM (24-hour) from 5:30 PM, 5:30p, 5 pm, 17:30, 1730, noon, an Excel time, or a date with a time. */
export function parseTime(v: Cell | undefined): string | null | undefined {
  if (v == null || v === "") return undefined;
  if (v instanceof Date) return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  // An Excel time that arrived as a fraction of a day.
  if (/^0?\.\d+$/.test(v.trim())) {
    const minutes = Math.round(Number(v.trim()) * 1440) % 1440;
    return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
  }
  const s = v.trim().toLowerCase().replace(/\./g, "");
  if (s === "noon") return "12:00";
  if (s === "midnight") return "00:00";
  const m = s.match(/^(\d{1,2})(?::?(\d{2}))?\s*(a|am|p|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].startsWith("p") ? 12 : 0);
  } else if (!m[2] || h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

/** A Show Level as typed: "Level 2", "L2", "2" or a number cell. Undefined when blank, null when it can't be read. */
export function parseLevel(v: Cell | undefined): number | null | undefined {
  if (v == null || v === "" || v instanceof Date) return v instanceof Date ? null : undefined;
  const m = v
    .trim()
    .toLowerCase()
    .match(/^(?:level|lvl|l)?\s*(\d)$/);
  return m && Number(m[1]) >= 1 ? Number(m[1]) : null;
}

/** "Usual", "Usual crew", "Full" or blank mean the show type's usual crew, not a Show Format. */
const USUAL_FORMAT = new Set(["usual", "usualcrew", "full", "fullcrew", "none", "standard"]);

const plainName = (s: string) => s.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();

/**
 * A game's name with its sport in front (Jake, 2026-12-09): "Alabama St" for Women's Basketball becomes
 * "Women's Basketball vs Alabama St". A name that already starts with the sport is left alone, one that starts
 * "at" or "vs" keeps its word ("at Alabama St" becomes "Women's Basketball at Alabama St"), and a blank sport
 * changes nothing. The template has no Home/Away column, so everything else reads "vs".
 */
export function gameNameWithSport(title: string, sport: string | null | undefined) {
  const sp = sport?.trim();
  const name = title.trim();
  if (!sp) return name;
  const lower = plainName(name);
  const lead = plainName(sp);
  if (lower === lead || lower.startsWith(`${lead} `)) return name;
  if (/^(vs\.?|v\.?|versus|at|@)(\s|$)/i.test(name)) return `${sp} ${name}`.slice(0, 200);
  return `${sp} vs ${name}`.slice(0, 200);
}

export type GameDraft = {
  line: number;
  title: string;
  showTypeId: number;
  showTypeName: string;
  /** The second crew's show type, when the game has two. */
  showTypeId2: number | null;
  showTypeName2: string | null;
  callTime: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  sport: string | null;
  outlet: string | null;
  notes: string | null;
  /** The Show Level picked in the file (1, 2, 3...), or null for the show type's starting level. */
  level: number | null;
  /** The Show Format picked in the file, like "PCR-C", or null for the usual crew. */
  format: string | null;
};
export type GameProblem = { line: number; name: string; message: string };

/**
 * Turns a sheet's rows into games. The header row is the first that names at
 * least three known columns. Times before the call time are after midnight;
 * an end equal to the call is the next day. Rows that can't be read come back
 * as problems instead.
 */
export function planGames(grid: Cell[][], showTypes: { id: number; name: string; isTraining?: boolean | null }[]) {
  const headerAt = grid.findIndex((r) => r.filter((c) => typeof c === "string" && HEADER.has(squash(c))).length >= 3);
  if (headerAt === -1) return { error: "No header row found. The first row should name the columns, like Date, Game, Show type, Call time, End." };
  const keys = grid[headerAt].map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
  const missing = (["date", "showType", "call", "end"] as Key[]).filter((k) => !keys.includes(k));
  if (missing.length)
    return { error: `The file needs these columns: ${missing.map((k) => GAME_COLUMNS.find((c) => c.key === k)!.header).join(", ")}.` };

  const typeByName = new Map(showTypes.map((t) => [squash(t.name), t]));
  const games: GameDraft[] = [];
  const problems: GameProblem[] = [];
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells: Partial<Record<Key, Cell>> = {};
    grid[i].forEach((c, j) => {
      const k = keys[j];
      if (k && !(typeof c === "string" && !c.trim())) cells[k] ??= typeof c === "string" ? c.trim() : c;
    });
    if (!Object.keys(cells).length) continue;
    const line = i + 1;
    const text = (k: Key) => (typeof cells[k] === "string" ? (cells[k] as string) : cells[k] instanceof Date ? "" : null) || null;
    // A training needs no game name (Jake, 2026-10-16): it's named after its show type, like New Game does.
    const trainingType = typeByName.get(squash(text("showType") ?? ""));
    const title = text("title") ?? (isTrainingType(trainingType) ? trainingType!.name : null);
    const fail = (message: string) => problems.push({ line, name: title ?? "(no name)", message });
    if (!title) {
      fail("Needs the game's name.");
      continue;
    }
    const day = parseDay(cells.date);
    if (!day) {
      fail(day === undefined ? "Needs a date." : `Couldn't read the date "${String(cells.date)}". Use a date like 10/17/2026.`);
      continue;
    }
    const type = typeByName.get(squash(text("showType") ?? ""));
    if (!type) {
      fail(text("showType") ? `There's no show type called "${text("showType")}".` : "Needs a show type.");
      continue;
    }
    const second = text("showType2");
    const type2 = second ? typeByName.get(squash(second)) : undefined;
    if (second && !type2) {
      fail(`There's no show type called "${second}" for the second show type.`);
      continue;
    }
    const call = parseTime(cells.call);
    const end = parseTime(cells.end);
    const onAir = parseTime(cells.onAir);
    if (!call || !end) {
      fail(
        `Couldn't read the ${!call ? "call time" : "end time"}${cells[!call ? "call" : "end"] ? ` "${String(cells[!call ? "call" : "end"])}"` : ""}. Use a time like 5:30 PM.`,
      );
      continue;
    }
    if (onAir === null) {
      fail(`Couldn't read the on-air time "${String(cells.onAir)}". Use a time like 6:00 PM, or leave it blank.`);
      continue;
    }
    const level = parseLevel(cells.level);
    if (level === null) {
      fail(`Couldn't read the show level "${String(cells.level)}". Use Level 1, Level 2 or Level 3, or leave it blank.`);
      continue;
    }
    const format = text("format");
    const at = (t: string) => `${t < call ? addDays(day, 1) : day} ${t}:00`;
    const callTime = `${day} ${call}:00`;
    const endsAt = end === call ? `${addDays(day, 1)} ${end}:00` : at(end);
    const startsAt = onAir ? at(onAir) : callTime;
    games.push({
      line,
      title: title.slice(0, 200),
      showTypeId: type.id,
      showTypeName: type.name,
      showTypeId2: type2 && type2.id !== type.id ? type2.id : null,
      showTypeName2: type2 && type2.id !== type.id ? type2.name : null,
      callTime,
      startsAt: startsAt > endsAt ? callTime : startsAt,
      endsAt,
      venue: text("venue"),
      sport: text("sport"),
      outlet: text("outlet"),
      notes: text("notes")?.slice(0, 2000) ?? null,
      level: level ?? null,
      format: format && !USUAL_FORMAT.has(squash(format)) ? format.slice(0, 30) : null,
    });
  }
  return { games, problems };
}
