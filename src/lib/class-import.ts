import { termOf } from "@/lib/tardies";
import { addDays, instantOf, localOf, zone } from "@/lib/time";

// Import Classes (Jake, 2026-11-17): a student's class schedule, exported from Outlook, Google Calendar or Canvas as
// a calendar file (.ics), becomes weekly "not available" times on the Availability tab. Only classes that repeat every
// week come in; one-off events (exams, meetings) are left out. Nothing here is server-only, so the tests share it.

export type ClassBlock = {
  /** The class name (SUMMARY), shown as the time's note. */
  title: string;
  /** First day it applies, YYYY-MM-DD (today if the class started earlier). */
  startDay: string;
  /** HH:MM, department time. */
  startTime: string;
  endTime: string;
  /** Weekdays it repeats on, 0 = Sunday. */
  repeatDays: number[];
  /** Last day, YYYY-MM-DD: the calendar's own end, or the end of the semester. */
  untilDay: string;
};

export type ClassImport = { classes: ClassBlock[]; skipped: number };

/** The most classes one file brings in. */
export const MAX_CLASSES = 40;

const DAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Outlook writes Windows zone names. These cover the US.
const WINDOWS_ZONES: Record<string, string> = {
  "Eastern Standard Time": "America/New_York",
  "Central Standard Time": "America/Chicago",
  "Mountain Standard Time": "America/Denver",
  "US Mountain Standard Time": "America/Phoenix",
  "Pacific Standard Time": "America/Los_Angeles",
  "Alaskan Standard Time": "America/Anchorage",
  "Hawaiian Standard Time": "Pacific/Honolulu",
  UTC: "UTC",
};

const knownZone = (tz: string) => {
  const name = WINDOWS_ZONES[tz] ?? tz;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return null;
  }
};

/** Lines of the file with folded lines joined back up. */
export function unfold(ics: string) {
  return ics
    .replace(/\r\n/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
}

export const unescape = (v: string) =>
  v
    .replace(/\\n/gi, " ")
    .replace(/\\([,;\\])/g, "$1")
    .trim();

export type Prop = { params: Record<string, string>; value: string };

export function parseLine(line: string): [string, Prop] | null {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const [name, ...params] = line.slice(0, colon).split(";");
  const out: Record<string, string> = {};
  for (const p of params) {
    const eq = p.indexOf("=");
    if (eq > 0) out[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return [name.toUpperCase(), { params: out, value: line.slice(colon + 1) }];
}

/** A DTSTART/DTEND/UNTIL value as a wall-clock time in the department's zone ("YYYY-MM-DD HH:MM:SS"), or null for a date only. */
export function toLocal(prop: Prop, deptZone: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(prop.value.trim());
  if (!m || prop.params.VALUE === "DATE" || m[4] === undefined) return null;
  const wall = `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] ?? "00"}`;
  if (m[7]) return localOf(Date.parse(`${wall.replace(" ", "T")}Z`), deptZone);
  const tz = prop.params.TZID ? knownZone(prop.params.TZID) : null;
  return tz && tz !== deptZone ? localOf(instantOf(wall, tz), deptZone) : wall;
}

const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const lastDayOfTerm = (day: string) => addDays(termOf(day).end, -1);

/**
 * The weekly classes in a calendar file. `today` is YYYY-MM-DD in the department's zone. Classes that already ended,
 * repeat other than weekly, or cross midnight are skipped and counted.
 */
export function parseClassCalendar(ics: string, today: string, deptZone = zone()): ClassImport {
  const classes: ClassBlock[] = [];
  let skipped = 0;
  let current: Map<string, Prop> | null = null;
  const seen = new Set<string>();
  for (const line of unfold(ics)) {
    if (line === "BEGIN:VEVENT") {
      current = new Map();
      continue;
    }
    if (line === "END:VEVENT") {
      const ev = current;
      current = null;
      if (!ev) continue;
      const block = toBlock(ev, today, deptZone);
      if (block === "ignore") continue;
      if (!block) {
        skipped++;
        continue;
      }
      const key = `${block.startTime}|${block.endTime}|${block.repeatDays.join(",")}|${block.untilDay}|${block.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (classes.length < MAX_CLASSES) classes.push(block);
      else skipped++;
      continue;
    }
    if (current) {
      const parsed = parseLine(line);
      // The first of each property counts (an EXDATE list and the like are left alone).
      if (parsed && !current.has(parsed[0])) current.set(parsed[0], parsed[1]);
    }
  }
  return { classes, skipped };
}

/** One event as a weekly block; null when it can't be one; "ignore" for events that aren't classes at all. */
function toBlock(ev: Map<string, Prop>, today: string, deptZone: string): ClassBlock | null | "ignore" {
  if (ev.get("STATUS")?.value.toUpperCase() === "CANCELLED") return "ignore";
  // An exception to a repeating class (RECURRENCE-ID) changes one day; the series itself covers the week.
  if (ev.has("RECURRENCE-ID")) return "ignore";
  const rrule = ev.get("RRULE")?.value;
  if (!rrule) return "ignore"; // a one-off event: an exam, a meeting
  const start = ev.get("DTSTART") && toLocal(ev.get("DTSTART")!, deptZone);
  const end = ev.get("DTEND") && toLocal(ev.get("DTEND")!, deptZone);
  if (!start || !end) return null;
  if (end.slice(0, 10) !== start.slice(0, 10) || end <= start) return null;
  const rule = Object.fromEntries(rrule.split(";").map((p) => p.split("=") as [string, string]));
  if (rule.FREQ !== "WEEKLY" || (rule.INTERVAL && rule.INTERVAL !== "1")) return null;
  const startDay = start.slice(0, 10);
  const days = rule.BYDAY
    ? [...new Set(rule.BYDAY.split(",").map((d) => DAYS[d.replace(/^[+-]?\d+/, "").toUpperCase()]))].filter((d) => d !== undefined).sort()
    : [weekdayOf(startDay)];
  if (!days.length) return null;
  let untilDay: string;
  if (rule.UNTIL) {
    const u = toLocal({ params: {}, value: rule.UNTIL }, deptZone);
    untilDay = u ? u.slice(0, 10) : /^\d{8}/.test(rule.UNTIL) ? `${rule.UNTIL.slice(0, 4)}-${rule.UNTIL.slice(4, 6)}-${rule.UNTIL.slice(6, 8)}` : "";
    if (!untilDay) return null;
  } else if (rule.COUNT && Number(rule.COUNT) > 0) {
    untilDay = addDays(startDay, Math.ceil(Number(rule.COUNT) / days.length) * 7 - 1);
  } else {
    untilDay = lastDayOfTerm(startDay > today ? startDay : today);
  }
  if (untilDay < today) return null; // already over
  const title =
    unescape(ev.get("SUMMARY")?.value ?? "")
      .slice(0, 80)
      .trim() || "Class";
  return {
    title,
    startDay: startDay > today ? startDay : today,
    startTime: start.slice(11, 16),
    endTime: end.slice(11, 16),
    repeatDays: days,
    untilDay,
  };
}
