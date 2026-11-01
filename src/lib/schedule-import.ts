import { parseTime } from "@/lib/game-import";
import { parseDay, type Cell } from "@/lib/staff-import";
import { addDays } from "@/lib/time";

// Reading a whole schedule from a spreadsheet for Schedule › Tools › Import
// Schedule (Jake, 2026-10-16): one row per shift with its game, position and
// (optionally) employee, the same columns Export Schedule writes, so a file
// exported from CallTime, Humanity or a hand-made sheet all come back in.

export const SCHEDULE_COLUMNS = [
  { key: "date", header: "Date", aliases: ["game date", "shift date", "event date"] },
  { key: "title", header: "Game", aliases: ["title", "event", "game name", "event name", "opponent", "matchup"] },
  { key: "showType", header: "Show Type", aliases: ["show", "production", "showtype"] },
  { key: "venue", header: "Venue", aliases: ["location", "place", "facility", "site"] },
  // Picks a show type's sport, like Videoboard's (Jake, 2026-10-29).
  { key: "sport", header: "Sport", aliases: [] },
  { key: "position", header: "Position", aliases: ["role", "job"] },
  { key: "employee", header: "Employee", aliases: ["name", "person", "crew", "crew member", "staff", "worker", "assigned to", "employee name"] },
  { key: "call", header: "Call Time", aliases: ["call", "crew call", "start", "start time", "starts", "shift start"] },
  { key: "end", header: "End Time", aliases: ["end", "ends", "finish", "shift end"] },
  { key: "onAir", header: "On Air", aliases: ["air time", "game time", "kickoff", "tip", "tipoff", "first pitch"] },
  { key: "status", header: "Status", aliases: [] },
] as const;
type Key = (typeof SCHEDULE_COLUMNS)[number]["key"];

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER = new Map<string, Key>(SCHEDULE_COLUMNS.flatMap((c) => [c.header, ...c.aliases].map((h) => [squash(h), c.key] as [string, Key])));

/** The header row: the first that names a Position column and at least three known columns. */
function headerRow(grid: Cell[][]) {
  return grid.findIndex((r) => {
    const keys = r.map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
    return keys.includes("position") && keys.filter(Boolean).length >= 3;
  });
}

/** A file of shifts (it has a Position column) rather than a list of games. */
export const isScheduleFile = (grid: Cell[][]) => headerRow(grid) !== -1;

export type ShiftDraft = {
  line: number;
  title: string;
  day: string;
  showTypeId: number;
  showTypeName: string;
  venue: string | null;
  sport: string | null;
  onAir: string | null;
  positionId: number;
  positionName: string;
  personId: number | null;
  personName: string | null;
  startsAt: string;
  endsAt: string;
  /** Posted for crew to pick up themselves (Status "Open shift"). */
  pickup: boolean;
  /** Trainings: when the session starts, since a day can have more than one with the same name. */
  sessionAt: string | null;
};
export type ScheduleProblem = { line: number; name: string; message: string };

type Named = { id: number; name: string; isTraining?: boolean | null };
type Person = { id: number; firstName: string; lastName: string; email: string | null };

/**
 * Turns a sheet's rows into shifts. Times before the call time are after
 * midnight; an end equal to the call is the next day. Employees are matched by
 * "First Last", "Last, First" or email; a blank employee is an open spot. Rows
 * that can't be read come back as problems instead.
 */
export function planSchedule(grid: Cell[][], showTypes: Named[], positions: Named[], people: Person[]) {
  const headerAt = headerRow(grid);
  if (headerAt === -1)
    return { error: "No header row found. The first row should name the columns, like Date, Game, Show Type, Position, Employee." };
  const keys = grid[headerAt].map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
  const missing = (["date", "showType", "position", "call", "end"] as Key[]).filter((k) => !keys.includes(k));
  if (missing.length)
    return { error: `The file needs these columns: ${missing.map((k) => SCHEDULE_COLUMNS.find((c) => c.key === k)!.header).join(", ")}.` };

  const typeByName = new Map(showTypes.map((t) => [squash(t.name), t]));
  const positionByName = new Map(positions.map((p) => [squash(p.name), p]));
  const byName = new Map<string, Person[]>();
  const index = (k: string, p: Person) => {
    if (!k) return;
    const list = byName.get(k) ?? [];
    if (!list.includes(p)) byName.set(k, [...list, p]);
  };
  for (const p of people) {
    index(squash(`${p.firstName}${p.lastName}`), p);
    index(squash(`${p.lastName}${p.firstName}`), p);
    if (p.email) index(p.email.trim().toLowerCase(), p);
  }

  const shifts: ShiftDraft[] = [];
  const problems: ScheduleProblem[] = [];
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells: Partial<Record<Key, Cell>> = {};
    grid[i].forEach((c, j) => {
      const k = keys[j];
      if (k && !(typeof c === "string" && !c.trim())) cells[k] ??= typeof c === "string" ? c.trim() : c;
    });
    if (!Object.keys(cells).length) continue;
    const line = i + 1;
    const text = (k: Key) => (typeof cells[k] === "string" ? (cells[k] as string) : null) || null;
    let title = text("title");
    const fail = (message: string) => problems.push({ line, name: title ?? "(no game)", message });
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
    // A training needs no game (Jake, 2026-10-16): it's named after its show type, like New Game does.
    title ??= isTrainingType(type) ? type.name : null;
    if (!title) {
      fail("Needs the game's name.");
      continue;
    }
    const position = positionByName.get(squash(text("position") ?? ""));
    if (!position) {
      fail(text("position") ? `There's no position called "${text("position")}".` : "Needs a position.");
      continue;
    }
    let person: Person | null = null;
    const who = text("employee");
    if (who) {
      const found = byName.get(who.includes("@") ? who.toLowerCase() : squash(who)) ?? [];
      if (found.length !== 1) {
        fail(found.length ? `More than one employee is named "${who}". Use their email instead.` : `There's no employee named "${who}".`);
        continue;
      }
      person = found[0];
    }
    const call = parseTime(cells.call);
    const end = parseTime(cells.end);
    if (!call || !end) {
      const k = !call ? "call" : "end";
      fail(`Couldn't read the ${!call ? "call time" : "end time"}${cells[k] ? ` "${String(cells[k])}"` : ""}. Use a time like 5:30 PM.`);
      continue;
    }
    const onAir = parseTime(cells.onAir);
    if (onAir === null) {
      fail(`Couldn't read the on-air time "${String(cells.onAir)}". Use a time like 6:00 PM, or leave it blank.`);
      continue;
    }
    shifts.push({
      line,
      title: title.slice(0, 200),
      sessionAt: isTrainingType(type) ? `${day} ${call}:00` : null,
      day,
      showTypeId: type.id,
      showTypeName: type.name,
      venue: text("venue"),
      sport: text("sport"),
      onAir: onAir ? `${onAir < call ? addDays(day, 1) : day} ${onAir}:00` : null,
      positionId: position.id,
      positionName: position.name,
      personId: person?.id ?? null,
      personName: person ? `${person.firstName} ${person.lastName}` : null,
      startsAt: `${day} ${call}:00`,
      endsAt: `${end <= call ? addDays(day, 1) : day} ${end}:00`,
      pickup: !person && squash(text("status") ?? "") === "openshift",
    });
  }
  return { shifts, problems };
}

/** A training show type (its name has "train" in it), as on the New Game form. */
export { isTrainingType } from "@/lib/positions";
import { isTrainingType } from "@/lib/positions";

/** The game a shift row belongs to: same name, date and show type, and for trainings the same start time. */
export const gameKey = (s: { title: string; day: string; showTypeId: number; sessionAt?: string | null }) =>
  `${squash(s.title)}|${s.day}|${s.showTypeId}|${s.sessionAt ?? ""}`;
