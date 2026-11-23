import { parseTime } from "@/lib/game-import";
import { parseDay, type Cell } from "@/lib/staff-import";
import { addDays } from "@/lib/time";
import { HISTORY_FIELDS, type FieldKey } from "@/lib/history-fields";

export { HISTORY_FIELDS, type FieldKey };

// Import Work History (Jake, 2026-11-23): reads shifts people worked before CallTime from Humanity's export (or
// any sheet of shifts) so each person's history is complete. Humanity's Shifts and Timesheets exports name their
// columns differently from report to report, so columns are found by name and the administrator can change
// which column is which before importing.

/** Which column (0-based) each field reads from; a missing field isn't in the file. */
export type Mapping = Partial<Record<FieldKey, number>>;

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9@.]/g, "");
const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const ALIAS = new Map<string, FieldKey>(HISTORY_FIELDS.flatMap((f) => f.aliases.map((a) => [bare(a), f.key] as [string, FieldKey])));

/** The header row (the first of the first 20 that names two known columns, one of them a date or start) and its columns. */
export function findHeader(grid: Cell[][]): { at: number; headers: string[]; mapping: Mapping } | null {
  for (let i = 0; i < Math.min(grid.length, 20); i++) {
    const mapping = autoMap(grid[i]);
    if (Object.keys(mapping).length >= 2 && (mapping.date != null || mapping.start != null))
      return { at: i, headers: grid[i].map((c, j) => (typeof c === "string" && c.trim() ? c.trim() : `Column ${j + 1}`)), mapping };
  }
  return null;
}

/** Each known field's column, by header name. The first column that names a field wins. */
export function autoMap(row: Cell[]): Mapping {
  const mapping: Mapping = {};
  row.forEach((c, j) => {
    const key = typeof c === "string" ? ALIAS.get(bare(c)) : undefined;
    if (key && mapping[key] == null) mapping[key] = j;
  });
  return mapping;
}

export type HistoryPerson = {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  employeeId?: string | null;
  bannerId?: string | null;
};
export type Named = { id: number; name: string };

export type HistoryDraft = {
  line: number;
  personId: number;
  day: string;
  startsAt: string | null;
  endsAt: string | null;
  minutes: number;
  positionName: string;
  positionId: number | null;
  showTypeName: string;
  showTypeId: number | null;
  title: string;
  location: string;
  notes: string;
  dedupeKey: string;
};
export type HistoryProblem = { line: number; name: string; message: string };
/** A name in the file that isn't one employee in CallTime: the administrator picks who it is, or skips it. */
export type Unmatched = { key: string; label: string; rows: number; reason: "none" | "several" };

const pad = (n: number) => String(n).padStart(2, "0");

/** A day and/or a time from one cell: a spreadsheet date-time, "10/17/2026 5:30 PM", "2026-10-17 17:30:00" or "5:30 PM". */
export function parseWhen(v: Cell | undefined): { day?: string; time?: string } | null {
  if (v == null || v === "") return {};
  if (v instanceof Date) {
    const time = `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
    // A time on its own comes out of Excel on 1899-12-30.
    if (v.getUTCFullYear() <= 1900) return { time };
    const day = parseDay(v) ?? undefined;
    return time === "00:00" ? { day } : { day, time };
  }
  const s = v.trim().replace(/(\d{1,2}:\d{2}):\d{2}(\.\d+)?/, "$1");
  const t = parseTime(s);
  if (t) return { time: t };
  const m = s.match(/^(.*?\d)(?:,?\s+(?:at\s+)?|T)(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?m?\.?)?)$/i);
  if (m) {
    const day = parseDay(m[1].trim());
    const time = parseTime(m[2].trim());
    if (day && time) return { day, time };
  }
  const d = parseDay(s);
  return d ? { day: d } : null;
}

/** "5:30 PM - 10 PM" or "5:30pm to 10pm" in one cell, as two times. */
export function parseRange(v: Cell | undefined): [string, string] | null {
  if (typeof v !== "string") return null;
  const parts = v.split(/\s*[–—-]\s*|\s+to\s+/i);
  if (parts.length !== 2) return null;
  const a = parseWhen(parts[0]);
  const b = parseWhen(parts[1]);
  return a?.time && b?.time && !a.day && !b.day ? [a.time, b.time] : null;
}

/** Hours as minutes, from 5.5, "5.5 hrs", "5:30" or a spreadsheet time. */
export function parseHours(v: Cell | undefined): number | null | undefined {
  if (v == null || v === "") return undefined;
  if (v instanceof Date) return v.getUTCFullYear() <= 1900 ? v.getUTCHours() * 60 + v.getUTCMinutes() : null;
  const s = v.trim().toLowerCase();
  let m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = s.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(h|hr|hrs|hours?)?$/);
  if (m) return Math.round(Number(m[1]) * 60);
  return null;
}

const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const plusMinutes = (day: string, time: string, add: number) => {
  const total = minutesOf(time) + add;
  return `${addDays(day, Math.floor(total / 1440))} ${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}:00`;
};

/** The person a row names, as a key and a label for the Who Is This? list. */
function identity(cells: Partial<Record<FieldKey, string | Cell>>) {
  const text = (k: FieldKey) => (typeof cells[k] === "string" ? (cells[k] as string).trim() : "");
  const name = text("employee") || [text("firstName"), text("lastName")].filter(Boolean).join(" ");
  const email = text("email").toLowerCase();
  const id = text("employeeId");
  if (!name && !email && !id) return null;
  const key = squash(email || name || `id:${id}`);
  return { key, label: name || email || `Employee ID ${id}`, name, email, id };
}

export type PlanOptions = {
  headerAt: number;
  mapping: Mapping;
  people: HistoryPerson[];
  positions: Named[];
  showTypes: Named[];
  /** One employee's history: every row is theirs, and rows naming someone else are left out. */
  forPersonId?: number | null;
  /** Who each unmatched name is (a person's id), or 0 to leave their rows out. */
  picks?: Record<string, number>;
};

/**
 * Turns a sheet's rows into worked shifts. Each row needs a day and either times or hours. When the file has
 * an Hours column it wins over the times (Humanity's hours leave out unpaid breaks). An end at or before the
 * start is the next day. People are matched by employee ID, email, "First Last" or "Last, First".
 */
export function planHistory(grid: Cell[][], o: PlanOptions) {
  const { mapping } = o;
  const byKey = new Map<string, HistoryPerson[]>();
  const index = (k: string, p: HistoryPerson) => {
    if (!k) return;
    const list = byKey.get(k) ?? [];
    if (!list.includes(p)) byKey.set(k, [...list, p]);
  };
  for (const p of o.people) {
    index(`n:${bare(`${p.firstName}${p.lastName}`)}`, p);
    index(`n:${bare(`${p.lastName}${p.firstName}`)}`, p);
    if (p.email) index(`e:${p.email.trim().toLowerCase()}`, p);
    if (p.employeeId?.trim()) index(`i:${bare(p.employeeId)}`, p);
    if (p.bannerId?.trim()) index(`i:${bare(p.bannerId)}`, p);
  }
  const lookup = (who: NonNullable<ReturnType<typeof identity>>) => {
    for (const k of [who.id && `i:${bare(who.id)}`, who.email && `e:${who.email}`, who.name && `n:${bare(who.name)}`]) {
      const found = k ? byKey.get(k) : undefined;
      if (found?.length) return found;
    }
    return [];
  };
  const positionByName = new Map(o.positions.map((p) => [bare(p.name), p]));
  const typeByName = new Map(o.showTypes.map((t) => [bare(t.name), t]));
  const forPerson = o.forPersonId ? o.people.find((p) => p.id === o.forPersonId) : null;

  const rows: HistoryDraft[] = [];
  const problems: HistoryProblem[] = [];
  const unmatched = new Map<string, Unmatched>();
  let otherPeople = 0;
  let skippedByPick = 0;
  for (let i = o.headerAt + 1; i < grid.length; i++) {
    const cells: Partial<Record<FieldKey, Cell>> = {};
    for (const [k, j] of Object.entries(mapping) as [FieldKey, number][]) {
      const c = grid[i]?.[j];
      if (c != null && !(typeof c === "string" && !c.trim())) cells[k] = typeof c === "string" ? c.trim() : c;
    }
    if (!Object.keys(cells).length) continue;
    const line = i + 1;
    const text = (k: FieldKey) => (typeof cells[k] === "string" ? (cells[k] as string).slice(0, 200) : "");
    const who = identity(cells);
    // Humanity puts totals and blank "Open shift" rows in its reports; a row with no one on it isn't anyone's work.
    if (who && /^(total|totals|grand total|open shifts?)$/i.test(who.label)) continue;
    const fail = (message: string) => problems.push({ line, name: who?.label ?? forPerson?.firstName ?? "(no one)", message });

    let personId: number;
    if (forPerson) {
      if (who) {
        const found = lookup(who);
        if (!found.includes(forPerson)) {
          otherPeople++;
          continue;
        }
      }
      personId = forPerson.id;
    } else {
      if (!who) {
        fail("Needs the employee's name or email.");
        continue;
      }
      const pick = o.picks?.[who.key];
      const found = lookup(who);
      if (pick === 0) {
        skippedByPick++;
        continue;
      }
      if (pick && o.people.some((p) => p.id === pick)) personId = pick;
      else if (found.length === 1) personId = found[0].id;
      else {
        const u = unmatched.get(who.key) ?? { key: who.key, label: who.label, rows: 0, reason: found.length ? "several" : "none" };
        u.rows++;
        unmatched.set(who.key, u);
        continue;
      }
    }

    const start = parseWhen(cells.start);
    const end = parseWhen(cells.end);
    const range = parseRange(cells.start);
    const date = parseDay(cells.date);
    if (cells.date != null && date === null && !start?.day) {
      fail(`Couldn't read the date "${String(cells.date)}". Use a date like 10/17/2026.`);
      continue;
    }
    if (start === null && !range) {
      fail(`Couldn't read the start "${String(cells.start)}". Use a time like 5:30 PM.`);
      continue;
    }
    if (end === null) {
      fail(`Couldn't read the end "${String(cells.end)}". Use a time like 10:00 PM.`);
      continue;
    }
    const day = date || start?.day;
    if (!day) {
      fail("Needs a date.");
      continue;
    }
    const from = range?.[0] ?? start?.time;
    const to = range?.[1] ?? end?.time;
    const hours = parseHours(cells.hours);
    if (hours === null) {
      fail(`Couldn't read the hours "${String(cells.hours)}". Use a number like 4.5.`);
      continue;
    }
    let startsAt: string | null = null;
    let endsAt: string | null = null;
    let minutes: number | undefined = hours;
    if (from) {
      startsAt = `${day} ${from}:00`;
      if (to) {
        const endDay = end?.day ?? (minutesOf(to) <= minutesOf(from) ? addDays(day, 1) : day);
        endsAt = `${endDay} ${to}:00`;
        const span = Math.round((Date.parse(`${endsAt.replace(" ", "T")}Z`) - Date.parse(`${startsAt.replace(" ", "T")}Z`)) / 60000);
        minutes ??= span;
      } else if (minutes != null) endsAt = plusMinutes(day, from, minutes);
    }
    if (minutes == null) {
      fail("Needs an end time or hours.");
      continue;
    }
    if (minutes <= 0 || minutes > 24 * 60) {
      fail(`${Math.round((minutes / 60) * 10) / 10} hours isn't a shift. Check the times or hours.`);
      continue;
    }
    const positionName = text("position");
    const showTypeName = text("showType");
    rows.push({
      line,
      personId,
      day,
      startsAt,
      endsAt,
      minutes,
      positionName,
      positionId: positionByName.get(bare(positionName))?.id ?? null,
      showTypeName,
      showTypeId: typeByName.get(bare(showTypeName))?.id ?? null,
      title: text("title"),
      location: text("location"),
      notes: typeof cells.notes === "string" ? cells.notes.slice(0, 1000) : "",
      dedupeKey: `${day}|${from ?? ""}|${bare(positionName)}`,
    });
  }
  return { rows, problems, unmatched: [...unmatched.values()].sort((a, b) => b.rows - a.rows), otherPeople, skippedByPick };
}

/** Column letters for the mapping list: A, B, … Z, AA. */
export function columnLetter(j: number): string {
  return j < 26 ? String.fromCharCode(65 + j) : columnLetter(Math.floor(j / 26) - 1) + columnLetter(j % 26);
}
