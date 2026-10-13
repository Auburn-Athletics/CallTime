// Event and shift times are wall-clock strings like "2026-10-17 14:30:00".
// These helpers work on them without letting the server's time zone shift
// anything: each string is read as UTC and formatted as UTC.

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

/** Monday of the week containing `day` (YYYY-MM-DD). */
export function weekStart(day: string): string {
  const d = toDate(day);
  const offset = (d.getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

export function today(timeZone = process.env.APP_TIME_ZONE ?? "America/Chicago"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** The current wall-clock time in the department's time zone, as a stored string. */
export function nowLocal(timeZone = process.env.APP_TIME_ZONE ?? "America/Chicago"): string {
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
  const suffix = h < 12 ? "a" : "p";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, "0")}${suffix}`;
}

export function formatDay(local: string): string {
  const d = toDate(local);
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function formatShortDay(local: string): string {
  const d = toDate(local);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function hoursBetween(start: string, end: string): number {
  return Math.max(0, (toDate(end).getTime() - toDate(start).getTime()) / 3_600_000);
}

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
