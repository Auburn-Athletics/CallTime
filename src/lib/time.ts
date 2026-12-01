// Event and shift times are wall-clock strings like "2026-10-17 14:30:00".
// These helpers work on them without letting the server's time zone shift
// anything: each string is read as UTC and formatted as UTC.

/**
 * Admin settings › Time and Language (Jake, 2026-10-15): the department's time
 * zone and how dates and times are written. The server keeps the current
 * choice on globalThis (refreshed from the database by getDb) and hands it to
 * browsers in the page, so every helper here reads the same thing on both.
 */
export type DateFormat = "mdy" | "dmy" | "ymd";
export type TimeFormat = "12" | "24";
export type TimePrefs = {
  country: string;
  timeZone: string;
  dateFormat: DateFormat;
  timeFormat: TimeFormat;
  /** The day weeks start on, 0 = Sunday (Jake, 2026-10-21). */
  weekStartsOn?: number;
};
export const DEFAULT_TIME_PREFS: TimePrefs = {
  country: "US",
  timeZone: (typeof process !== "undefined" && process.env.APP_TIME_ZONE) || "America/Chicago",
  dateFormat: "mdy",
  timeFormat: "12",
};
const holder = globalThis as unknown as { __TIME_PREFS?: TimePrefs };
export const timePrefs = (): TimePrefs => holder.__TIME_PREFS ?? DEFAULT_TIME_PREFS;
export function setTimePrefs(prefs: TimePrefs) {
  holder.__TIME_PREFS = prefs;
}
/** The locale for toLocaleDateString: day before month outside month-first places. */
export const dateLocale = () => (timePrefs().dateFormat === "dmy" ? "en-GB" : "en-US");
/** Options for toLocaleTimeString and friends that follow the 12/24-hour choice. */
export const hourOpts = (): Intl.DateTimeFormatOptions => ({ hourCycle: timePrefs().timeFormat === "24" ? "h23" : "h12" });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function toDate(local: string): Date {
  const [d, t = "00:00:00"] = local.replace("T", " ").split(" ");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm, ss = 0] = t.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh, mm, ss));
}

export function toLocal(date: Date): string {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

export function dayKey(local: string): string {
  return local.slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = toDate(day);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The day weeks start on, 0 = Sunday (Admin settings › Time and Language; Sunday unless picked). */
export const weekStartsOn = () => timePrefs().weekStartsOn ?? 0;

export const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The weekday names in the department's week order, short ("Sun") or long ("Sunday"). */
export const weekdayHeaders = (long = false) => Array.from({ length: 7 }, (_, i) => (long ? WEEKDAY_LONG : WEEKDAYS)[(weekStartsOn() + i) % 7]);

/** "Sunday to Saturday", or however the department's weeks run. */
export const weekSpan = () => `${WEEKDAY_LONG[weekStartsOn()]} to ${WEEKDAY_LONG[(weekStartsOn() + 6) % 7]}`;

/** The first day of the week containing `day` (YYYY-MM-DD): its Sunday, or the department's own start day. */
export function weekStart(day: string): string {
  return addDays(day, -((toDate(day).getUTCDay() - weekStartsOn() + 7) % 7));
}

export function today(timeZone = timePrefs().timeZone): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** The current wall-clock time in the department's time zone, as a stored string. */
export function nowLocal(timeZone = timePrefs().timeZone): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

export function formatTime(local: string): string {
  const d = toDate(local);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  if (timePrefs().timeFormat === "24") return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  const suffix = h < 12 ? "a" : "p";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

export function formatDay(local: string): string {
  return `${WEEKDAYS[toDate(local).getUTCDay()]}, ${formatShortDay(local)}`;
}

/** "Oct 14", or "14 Oct" where the day comes first. */
export function formatShortDay(local: string): string {
  const d = toDate(local);
  return timePrefs().dateFormat === "dmy" ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/**
 * A moment as "Oct 14, 2:30p" in the department's time zone and 12/24-hour choice (Nov 30 list, Jake: times match everywhere).
 * Use it for a real instant (a Slack message, "now"); stored wall-clock times are already in the department's zone.
 */
export const formatStamp = (local: string) => `${formatShortDay(local)}, ${formatTime(local)}`;

/** A date in figures in the chosen format: 10/14/2026, 14/10/2026 or 2026-10-14. */
export function formatNumericDate(local: string, withYear = true): string {
  const [y, m, d] = local.slice(0, 10).split("-");
  const mm = String(Number(m));
  const dd = String(Number(d));
  switch (timePrefs().dateFormat) {
    case "dmy":
      return withYear ? `${dd}/${mm}/${y}` : `${dd}/${mm}`;
    case "ymd":
      return withYear ? `${y}-${m}-${d}` : `${m}-${d}`;
    default:
      return withYear ? `${mm}/${dd}/${y}` : `${mm}/${dd}`;
  }
}

export const zone = () => timePrefs().timeZone;

const zoneFormats = new Map<string, Intl.DateTimeFormat>();
const offsetCache = new Map<string, number>();

/** Minutes the time zone is ahead of UTC at a real moment (negative in the US). */
function zoneOffset(ms: number, timeZone: string): number {
  // Offsets only change on the quarter hour, so one lookup covers each quarter hour.
  const key = `${timeZone}:${Math.floor(ms / 900_000)}`;
  const cached = offsetCache.get(key);
  if (cached !== undefined) return cached;
  let format = zoneFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    zoneFormats.set(timeZone, format);
  }
  const p = Object.fromEntries(format.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  const offset = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60_000);
  if (offsetCache.size > 5000) offsetCache.clear();
  offsetCache.set(key, offset);
  return offset;
}

/**
 * The real moment (ms since 1970) a stored wall-clock time happens in the
 * department's time zone. On the night clocks fall back, the repeated hour is
 * read as its first pass; on the night they spring forward, a skipped time is
 * read with the offset from before the change.
 */
export function instantOf(local: string, timeZone = zone()): number {
  const wall = toDate(local).getTime();
  const before = zoneOffset(wall - 43_200_000, timeZone);
  const after = zoneOffset(wall + 43_200_000, timeZone);
  if (before === after) return wall - before * 60_000;
  const fits = [wall - before * 60_000, wall - after * 60_000].filter((ms) => wall - zoneOffset(ms, timeZone) * 60_000 === ms);
  return fits.length ? Math.min(...fits) : wall - before * 60_000;
}

/**
 * The real moment of a stored wall-clock time recorded with its offset (minutes east of UTC when it happened; security
 * review, 2026-11-18). Without one it's instantOf's reading, so the repeated hour when clocks fall back is its first pass.
 */
export function instantAt(local: string, offset?: number | null, timeZone = zone()): number {
  return offset == null ? instantOf(local, timeZone) : toDate(local).getTime() - offset * 60_000;
}

/** The current wall-clock time, as nowLocal gives it, with the zone's offset at that same moment (minutes east of UTC). */
export function nowWithOffset(timeZone = zone()): { at: string; offset: number } {
  const ms = Math.floor(Date.now() / 1000) * 1000;
  const offset = zoneOffset(ms, timeZone);
  return { at: toLocal(new Date(ms + offset * 60_000)), offset };
}

/**
 * For a wall-clock time in the repeated hour on the night clocks fall back, the offsets of its first and second pass
 * (minutes east of UTC; -300 then -360 in Chicago). Null for any other time.
 */
export function repeatedOffsets(local: string, timeZone = zone()): { first: number; second: number } | null {
  const wall = toDate(local).getTime();
  const before = zoneOffset(wall - 43_200_000, timeZone);
  const after = zoneOffset(wall + 43_200_000, timeZone);
  if (before === after) return null;
  const fits = [before, after].filter((o) => zoneOffset(wall - o * 60_000, timeZone) === o);
  return fits.length > 1 ? { first: before, second: after } : null;
}

/** Whether a wall-clock time happens twice: the repeated hour on the night clocks fall back. */
export const isRepeatedTime = (local: string, timeZone = zone()) => repeatedOffsets(local, timeZone) != null;

/** The wall-clock time, as a stored string, of a real moment in the department's time zone. */
export function localOf(ms: number, timeZone = zone()): string {
  return toLocal(new Date(ms + zoneOffset(ms, timeZone) * 60_000));
}

/** A stored wall-clock time moved by real minutes (an hour more or less when clocks change in between). */
export function addMinutes(local: string, minutes: number, timeZone = zone()): string {
  return localOf(instantOf(local, timeZone) + minutes * 60_000, timeZone);
}

/**
 * Hours actually worked between two wall-clock times, counting the hour clocks
 * gain or lose when daylight saving time starts or ends in between.
 */
export function hoursBetween(start: string, end: string, timeZone = zone()): number {
  return Math.max(0, (instantOf(end, timeZone) - instantOf(start, timeZone)) / 3_600_000);
}

/**
 * Hours as shown anywhere in the app (Dec 1 list, Jake: one employee had three different hours on three pages): two
 * decimals with the zeros trimmed, so 7.75 reads 7.75 everywhere, and 8 reads 8. Pages used to round to one or two.
 */
export const formatHours = (n: number) => `${+n.toFixed(2)}`;

/** Value for an <input type="datetime-local">. */
export function toInputValue(local: string): string {
  return local.slice(0, 16).replace(" ", "T");
}

/** Reads an <input type="datetime-local"> value back into a stored string. */
export function fromInputValue(value: string): string {
  const v = value.replace("T", " ");
  return v.length === 16 ? `${v}:00` : v;
}

/** How long since `fromDay`, e.g. "2 yrs 3 mos", "5 mos", "12 days". */
export function timeSince(fromDay: string, toDay: string): string {
  const [fy, fm, fd] = fromDay.split("-").map(Number);
  const [ty, tm, td] = toDay.split("-").map(Number);
  let months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  if (months < 1) {
    const days = Math.max(0, Math.round((toDate(toDay).getTime() - toDate(fromDay).getTime()) / 86_400_000));
    return `${days} ${days === 1 ? "day" : "days"}`;
  }
  const years = Math.floor(months / 12);
  months %= 12;
  const y = years ? `${years} ${years === 1 ? "yr" : "yrs"}` : "";
  const m = months ? `${months} ${months === 1 ? "mo" : "mos"}` : "";
  return [y, m].filter(Boolean).join(" ");
}
