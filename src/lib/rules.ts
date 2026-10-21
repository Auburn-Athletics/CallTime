// Numbers a department sets for itself (Jake, 2026-10-21): the dollars in a
// Kronos unit, how long a pay period is, what counts as a late clock-in, how
// early crew can clock in, and when shift reminders go out. The server reads
// them with the time settings (src/db/index.ts) and the root layout hands the
// same values to the browser, so labels match on both sides.

export type PeriodLength = "weekly" | "biweekly" | "semimonthly" | "monthly";

export type Rules = {
  /** Dollars in one Kronos unit: a shift's pay ÷ this. */
  unitDollars: number;
  periodLength: PeriodLength;
  /** Time sheets mark a clock-in late when it's more than this many minutes after the shift starts. */
  lateAfter: number;
  /** The Late Clock-Ins report lists clock-ins from lateReportFrom to lateReportTo minutes late; null = no upper limit. */
  lateReportFrom: number;
  lateReportTo: number | null;
  /** Minutes before a shift crew can clock in; null = any time on the day of the shift. */
  clockInEarly: number | null;
  /** Minutes before a shift the first and second reminders go out; null = that reminder is off. */
  reminderFirst: number | null;
  reminderSecond: number | null;
  /** The Week Ahead goes out on this weekday (0 = Sunday) from this hour on, department time. */
  weekAheadDay: number;
  weekAheadHour: number;
};

export const DEFAULT_RULES: Rules = {
  unitDollars: 25,
  periodLength: "biweekly",
  lateAfter: 5,
  lateReportFrom: 2,
  lateReportTo: 10,
  clockInEarly: 5,
  reminderFirst: 24 * 60,
  reminderSecond: 60,
  weekAheadDay: 1,
  weekAheadHour: 7,
};

/** The app_settings key for each. */
export const RULE_KEYS: Record<keyof Rules, string> = {
  unitDollars: "kronosUnitDollars",
  periodLength: "payPeriodLength",
  lateAfter: "lateAfterMinutes",
  lateReportFrom: "lateReportFrom",
  lateReportTo: "lateReportTo",
  clockInEarly: "clockInEarlyMinutes",
  reminderFirst: "reminderFirstMinutes",
  reminderSecond: "reminderSecondMinutes",
  weekAheadDay: "weekAheadDay",
  weekAheadHour: "weekAheadHour",
};

export const PERIOD_LENGTHS: { id: PeriodLength; label: string }[] = [
  { id: "weekly", label: "Every Week" },
  { id: "biweekly", label: "Every 2 Weeks" },
  { id: "semimonthly", label: "Twice a Month (1st and 16th)" },
  { id: "monthly", label: "Every Month" },
];

export const CLOCK_IN_EARLY_CHOICES = [5, 10, 15, 20, 30] as const;
export const LATE_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 30, 45, 60] as const;
export const FIRST_REMINDER_CHOICES = [2 * 60, 3 * 60, 4 * 60, 6 * 60, 8 * 60, 12 * 60, 24 * 60, 36 * 60, 48 * 60, 72 * 60] as const;
export const SECOND_REMINDER_CHOICES = [15, 30, 45, 60, 90, 120] as const;

/** "60 minutes", "2 hours", "24 hours". */
export function duration(minutes: number) {
  if (minutes < 120) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} hours`;
}

const num = (v: string | undefined, ok: (n: number) => boolean) => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && ok(n) ? n : undefined;
};
const among = (choices: readonly number[]) => (n: number) => choices.includes(n);

/** Rules from the app_settings values (by key), anything missing or bad left at its default. */
export function parseRules(v: Record<string, string | undefined>): Rules {
  const d = DEFAULT_RULES;
  const offOr = (raw: string | undefined, ok: (n: number) => boolean, fallback: number | null) =>
    raw === "off" || raw === "any" ? null : (num(raw, ok) ?? fallback);
  return {
    unitDollars: num(v[RULE_KEYS.unitDollars], (n) => n > 0 && n <= 1000) ?? d.unitDollars,
    periodLength: PERIOD_LENGTHS.some((p) => p.id === v[RULE_KEYS.periodLength]) ? (v[RULE_KEYS.periodLength] as PeriodLength) : d.periodLength,
    lateAfter: num(v[RULE_KEYS.lateAfter], among(LATE_CHOICES)) ?? d.lateAfter,
    lateReportFrom: num(v[RULE_KEYS.lateReportFrom], among(LATE_CHOICES)) ?? d.lateReportFrom,
    lateReportTo: offOr(v[RULE_KEYS.lateReportTo], among(LATE_CHOICES), d.lateReportTo),
    clockInEarly: offOr(v[RULE_KEYS.clockInEarly], among(CLOCK_IN_EARLY_CHOICES), d.clockInEarly),
    reminderFirst: offOr(v[RULE_KEYS.reminderFirst], among(FIRST_REMINDER_CHOICES), d.reminderFirst),
    reminderSecond: offOr(v[RULE_KEYS.reminderSecond], among(SECOND_REMINDER_CHOICES), d.reminderSecond),
    weekAheadDay: num(v[RULE_KEYS.weekAheadDay], (n) => Number.isInteger(n) && n >= 0 && n <= 6) ?? d.weekAheadDay,
    weekAheadHour: num(v[RULE_KEYS.weekAheadHour], (n) => Number.isInteger(n) && n >= 0 && n <= 23) ?? d.weekAheadHour,
  };
}

const holder = globalThis as unknown as { __RULES?: Rules };
export const rules = (): Rules => holder.__RULES ?? DEFAULT_RULES;
export function setRules(r: Rules) {
  holder.__RULES = r;
}

/** A shift's pay in cents as units: pay ÷ the unit's dollars, to the cent. */
export const toUnits = (cents: number) => Math.round((cents / 100 / rules().unitDollars) * 100) / 100;
