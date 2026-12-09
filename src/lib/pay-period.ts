import { addDays, today, weekStart } from "@/lib/time";
import { workedHours } from "@/lib/clock";
import { rules, type PeriodLength } from "@/lib/rules";

// Pay periods are two weeks long (Jake, 2026-10-15) unless the department picks
// another length on Payroll › Pay Period (Jake, 2026-10-21): every week, every
// 2 weeks, twice a month (the 1st to the 15th and the 16th to the end) or every month.

/** The first pay period's start when none is set in Payroll › Pay Period: a Sunday. */
export const DEFAULT_PERIOD_START = "2026-01-04";

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
const DAYS: Partial<Record<PeriodLength, number>> = { weekly: 7, biweekly: 14 };
const firstOfMonth = (day: string, months = 0) => {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

/** The start of the pay period `day` is in. Weekly and 2-week periods count from `anchor`; the others follow the calendar. */
export function periodStartFor(day: string, anchor: string, length: PeriodLength = rules().periodLength) {
  const n = DAYS[length];
  if (n) {
    const offset = (((dayNumber(day) - dayNumber(anchor)) % n) + n) % n;
    return addDays(day, -offset);
  }
  if (length === "semimonthly" && Number(day.slice(8, 10)) >= 16) return `${day.slice(0, 7)}-16`;
  return firstOfMonth(day);
}

/** The first day of the pay period after the one starting on `from`. */
export function periodAfter(from: string, length: PeriodLength = rules().periodLength) {
  const n = DAYS[length];
  if (n) return addDays(from, n);
  if (length === "semimonthly" && from.slice(8, 10) === "01") return `${from.slice(0, 7)}-16`;
  return firstOfMonth(from, 1);
}

/** The first day of the pay period before the one starting on `from`. */
export const periodBefore = (from: string, anchor: string, length: PeriodLength = rules().periodLength) =>
  periodStartFor(addDays(from, -1), anchor, length);

/** The period to show: the one starting on ?start (snapped to a period), else the last one that has ended. */
export function pickPeriod(start: string | undefined, anchor: string, length: PeriodLength = rules().periodLength) {
  const from =
    start && /^\d{4}-\d{2}-\d{2}$/.test(start)
      ? periodStartFor(start, anchor, length)
      : periodBefore(periodStartFor(today(), anchor, length), anchor, length);
  const end = periodAfter(from, length);
  return { from, to: addDays(end, -1), end };
}

/**
 * Adjusted units (Jake, 2026-10-19): units rounded up to the next quarter, so
 * 3.01–3.25 → 3.25, 3.26–3.50 → 3.5, 3.51–3.75 → 3.75 and 3.76–3.99 → 4. Whole
 * and exact quarters stay as they are.
 */
export const adjustUnits = (units: number) => Math.ceil(Math.round(units * 100) / 25) / 4;

/**
 * Hours over 40 a week (security review, 2026-11-18): for each person, each week (the department's weeks, Sunday to
 * Saturday unless Admin settings says otherwise) of clock time they worked more than 40 hours in, and by how much.
 * It's shown on Pay Period and in its downloads for payroll to see. Pay amounts aren't changed: whether and how
 * overtime is paid is an HR policy call, not something CallTime decides.
 */
/** Hours in a week before overtime shows (40 unless Admin settings › Scheduling › Pay Period says otherwise). */
export const overtimeAfter = () => rules().overtimeAfter;
export function hoursOver40(punches: (Parameters<typeof workedHours>[0] & { personId: number })[], now: string) {
  const byWeek = new Map<string, { personId: number; week: string; hours: number }>();
  for (const p of punches) {
    const week = weekStart(p.clockIn.slice(0, 10));
    const key = `${p.personId}|${week}`;
    const row = byWeek.get(key) ?? { personId: p.personId, week, hours: 0 };
    row.hours += workedHours(p, p.clockOut ?? now);
    byWeek.set(key, row);
  }
  return [...byWeek.values()].filter((w) => w.hours > overtimeAfter() + 1e-9).map((w) => ({ ...w, over: w.hours - overtimeAfter() }));
}
