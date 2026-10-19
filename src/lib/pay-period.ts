import { addDays, today } from "@/lib/time";

/** Pay periods are two weeks long (Jake, 2026-10-15). */
export const PERIOD_DAYS = 14;
/** The first pay period's start when none is set in Payroll › Pay Period: a Sunday. */
export const DEFAULT_PERIOD_START = "2026-01-04";

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** The start of the pay period `day` is in, for periods every 14 days from `anchor`. */
export function periodStartFor(day: string, anchor: string) {
  const offset = (((dayNumber(day) - dayNumber(anchor)) % PERIOD_DAYS) + PERIOD_DAYS) % PERIOD_DAYS;
  return addDays(day, -offset);
}

/** The period to show: the one starting on ?start (snapped to a period), else the last one that has ended. */
export function pickPeriod(start: string | undefined, anchor: string) {
  const from = start && /^\d{4}-\d{2}-\d{2}$/.test(start) ? periodStartFor(start, anchor) : addDays(periodStartFor(today(), anchor), -PERIOD_DAYS);
  return { from, to: addDays(from, PERIOD_DAYS - 1), end: addDays(from, PERIOD_DAYS) };
}

/**
 * Adjusted units (Jake, 2026-10-19): units rounded up to the next quarter, so
 * 3.01–3.25 → 3.25, 3.26–3.50 → 3.5, 3.51–3.75 → 3.75 and 3.76–3.99 → 4. Whole
 * and exact quarters stay as they are.
 */
export const adjustUnits = (units: number) => Math.ceil(Math.round(units * 100) / 25) / 4;
