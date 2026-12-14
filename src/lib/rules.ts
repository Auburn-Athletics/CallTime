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
  // Round 3 (Jake, 2026-11-01).
  /** Graduation terms' months: Spring, Summer and Fall (1 = January). */
  gradSpring: number;
  gradSummer: number;
  gradFall: number;
  /** Minutes after a shift ends before someone still clocked in is flagged. */
  clockOutGrace: number;
  /** Hours a clock-in with no shift (Office Hours, trainings) runs before it's stopped. */
  noShiftLimit: number;
  /** How far past call time the crew picker looks for people who can come late; 0 = off. */
  comeLate: number;
  /** The crew picker warns when someone is within this many hours of their weekly limit; 0 = off. */
  nearLimit: number;
  /** Days before a certification expires that the warning starts. */
  certWarnDays: number;
  /** Birthday greetings go out from this hour, department time. */
  birthdayHour: number;
  /** How many days ahead a shift swap can reach. */
  swapDays: number;
  /** The longest one leave request can be, in days. */
  leaveMaxDays: number;
  /** Crew can't release a shift that starts within this many hours; 0 = off (Jake, 2026-11-26). */
  releaseCutoff: number;
  /** Whether pickups, swaps and leave wait for an administrator ("admin") or go through on their own ("auto"). */
  pickupApproval: Approval;
  swapApproval: Approval;
  leaveApproval: Approval;
  /** What I've Earned (Jake, 2026-12-14): a pay period opens when every time sheet in the department is confirmed ("all") or just the student's own ("own"). */
  earningsCheck: "all" | "own";
  /** Sign-in rules (Admin settings › Sign-In): days a sign-in lasts (for administrators too), wrong passwords before the account waits, how long it waits, how long an emailed code works, and the shortest password. */
  sessionDays: number;
  adminSessionDays: number;
  lockAttempts: number;
  lockMinutes: number;
  codeMinutes: number;
  passwordMin: number;
  // Dec 8 review (Jake, 2026-12-08): numbers that used to be fixed in the code.
  /** A warning goes out at every multiple of this many tardies in a semester. */
  tardyWarnAt: number;
  /** The month Summer and Fall terms start for tardies (Spring runs from January). */
  termSummer: number;
  termFall: number;
  /** Hours in a week before overtime shows on payroll. */
  overtimeAfter: number;
  /** Running Late opens this many minutes before a shift starts, stays open this many after, and offers up to runLateMax minutes. */
  lateOpensBefore: number;
  lateOpensAfter: number;
  runLateMax: number;
  /** Days Position Checklist ticks are kept, and hours a Delete Schedule can be undone. */
  checklistKeepDays: number;
  undoHours: number;
  /** The What Changed This Week email: weekday (0 = Sunday) and hour. */
  changesDay: number;
  changesHour: number;
  /** Quiet Hours starting point on each person's Profile (hour of the day). */
  quietFrom: number;
  quietTo: number;
  /** The New Game form's starting times, as minutes after midnight. */
  gameStart: number;
  gameOnAir: number;
  gameEnd: number;
};

export type Approval = "admin" | "auto";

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
  gradSpring: 5,
  gradSummer: 8,
  gradFall: 12,
  clockOutGrace: 30,
  noShiftLimit: 12,
  comeLate: 60,
  nearLimit: 3,
  certWarnDays: 30,
  birthdayHour: 8,
  swapDays: 60,
  leaveMaxDays: 120,
  releaseCutoff: 6,
  pickupApproval: "admin",
  swapApproval: "admin",
  leaveApproval: "admin",
  earningsCheck: "all",
  sessionDays: 30,
  adminSessionDays: 30,
  lockAttempts: 5,
  lockMinutes: 15,
  codeMinutes: 10,
  passwordMin: 12,
  tardyWarnAt: 3,
  termSummer: 6,
  termFall: 8,
  overtimeAfter: 40,
  lateOpensBefore: 180,
  lateOpensAfter: 60,
  runLateMax: 60,
  checklistKeepDays: 90,
  undoHours: 24,
  changesDay: 3,
  changesHour: 8,
  quietFrom: 23,
  quietTo: 7,
  gameStart: 17 * 60,
  gameOnAir: 18 * 60,
  gameEnd: 21 * 60,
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
  gradSpring: "gradSpringMonth",
  gradSummer: "gradSummerMonth",
  gradFall: "gradFallMonth",
  clockOutGrace: "clockOutGraceMinutes",
  noShiftLimit: "noShiftLimitHours",
  comeLate: "comeLateMinutes",
  nearLimit: "nearLimitHours",
  certWarnDays: "certWarnDays",
  birthdayHour: "birthdayHour",
  swapDays: "swapDays",
  leaveMaxDays: "leaveMaxDays",
  releaseCutoff: "releaseCutoffHours",
  pickupApproval: "pickupApproval",
  swapApproval: "swapApproval",
  leaveApproval: "leaveApproval",
  earningsCheck: "earningsCheck",
  sessionDays: "sessionDays",
  adminSessionDays: "adminSessionDays",
  lockAttempts: "lockAttempts",
  lockMinutes: "lockMinutes",
  codeMinutes: "codeMinutes",
  passwordMin: "passwordMin",
  tardyWarnAt: "tardyWarnAt",
  termSummer: "termSummerMonth",
  termFall: "termFallMonth",
  overtimeAfter: "overtimeAfterHours",
  lateOpensBefore: "lateOpensBefore",
  lateOpensAfter: "lateOpensAfter",
  runLateMax: "runLateMax",
  checklistKeepDays: "checklistKeepDays",
  undoHours: "undoHours",
  changesDay: "changesDay",
  changesHour: "changesHour",
  quietFrom: "quietFromHour",
  quietTo: "quietToHour",
  gameStart: "gameStartMinutes",
  gameOnAir: "gameOnAirMinutes",
  gameEnd: "gameEndMinutes",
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
export const CLOCK_OUT_GRACE_CHOICES = [10, 15, 30, 45, 60, 90, 120] as const;
export const NO_SHIFT_LIMIT_CHOICES = [2, 4, 6, 8, 10, 12, 16, 24] as const;
export const COME_LATE_CHOICES = [0, 15, 30, 45, 60, 90, 120] as const;
export const NEAR_LIMIT_CHOICES = [0, 1, 2, 3, 4, 5, 8] as const;
export const CERT_WARN_CHOICES = [7, 14, 21, 30, 45, 60, 90] as const;
export const SWAP_DAYS_CHOICES = [7, 14, 30, 60, 90, 120, 180] as const;
export const RELEASE_CUTOFF_CHOICES = [0, 1, 2, 3, 4, 6, 8, 12, 24, 48, 72] as const;
export const LEAVE_MAX_CHOICES = [7, 14, 30, 60, 90, 120, 180, 365] as const;
export const SESSION_DAY_CHOICES = [1, 3, 7, 14, 30, 60, 90] as const;
export const LOCK_ATTEMPT_CHOICES = [3, 5, 7, 10] as const;
export const LOCK_MINUTE_CHOICES = [5, 10, 15, 30, 60] as const;
export const CODE_MINUTE_CHOICES = [5, 10, 15, 30] as const;
// 12 at least (security review, 2026-11-18); a saved 8 or 10 reads as the default.
export const PASSWORD_MIN_CHOICES = [12, 14, 16] as const;
export const TARDY_WARN_CHOICES = [2, 3, 4, 5, 6, 10] as const;
export const OVERTIME_CHOICES = [35, 37.5, 40, 44, 48] as const;
export const LATE_OPENS_BEFORE_CHOICES = [60, 120, 180, 240, 360] as const;
export const LATE_OPENS_AFTER_CHOICES = [30, 60, 90, 120] as const;
export const RUN_LATE_MAX_CHOICES = [15, 30, 45, 60, 90] as const;
export const CHECKLIST_KEEP_CHOICES = [30, 60, 90, 180, 365] as const;
export const UNDO_HOUR_CHOICES = [1, 6, 12, 24, 48, 72] as const;
/** Every half hour of the day, as minutes after midnight, for the New Game form's starting times. */
export const GAME_TIME_CHOICES = Array.from({ length: 48 }, (_, i) => i * 30);

/** "60 minutes", "2 hours", "24 hours". */
export function duration(minutes: number) {
  if (minutes < 120) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  const h = minutes / 60;
  return `${+h.toFixed(2)} hours`;
}

const num = (v: string | undefined, ok: (n: number) => boolean) => {
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && ok(n) ? n : undefined;
};
const among = (choices: readonly number[]) => (n: number) => choices.includes(n);
const month = (n: number) => Number.isInteger(n) && n >= 1 && n <= 12;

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
    gradSpring: num(v[RULE_KEYS.gradSpring], month) ?? d.gradSpring,
    gradSummer: num(v[RULE_KEYS.gradSummer], month) ?? d.gradSummer,
    gradFall: num(v[RULE_KEYS.gradFall], month) ?? d.gradFall,
    clockOutGrace: num(v[RULE_KEYS.clockOutGrace], among(CLOCK_OUT_GRACE_CHOICES)) ?? d.clockOutGrace,
    noShiftLimit: num(v[RULE_KEYS.noShiftLimit], among(NO_SHIFT_LIMIT_CHOICES)) ?? d.noShiftLimit,
    comeLate: num(v[RULE_KEYS.comeLate], among(COME_LATE_CHOICES)) ?? d.comeLate,
    nearLimit: num(v[RULE_KEYS.nearLimit], among(NEAR_LIMIT_CHOICES)) ?? d.nearLimit,
    certWarnDays: num(v[RULE_KEYS.certWarnDays], among(CERT_WARN_CHOICES)) ?? d.certWarnDays,
    birthdayHour: num(v[RULE_KEYS.birthdayHour], (n) => Number.isInteger(n) && n >= 0 && n <= 23) ?? d.birthdayHour,
    swapDays: num(v[RULE_KEYS.swapDays], among(SWAP_DAYS_CHOICES)) ?? d.swapDays,
    leaveMaxDays: num(v[RULE_KEYS.leaveMaxDays], among(LEAVE_MAX_CHOICES)) ?? d.leaveMaxDays,
    releaseCutoff: num(v[RULE_KEYS.releaseCutoff], among(RELEASE_CUTOFF_CHOICES)) ?? d.releaseCutoff,
    pickupApproval: v[RULE_KEYS.pickupApproval] === "auto" ? "auto" : "admin",
    swapApproval: v[RULE_KEYS.swapApproval] === "auto" ? "auto" : "admin",
    leaveApproval: v[RULE_KEYS.leaveApproval] === "auto" ? "auto" : "admin",
    earningsCheck: v[RULE_KEYS.earningsCheck] === "own" ? "own" : "all",
    sessionDays: num(v[RULE_KEYS.sessionDays], among(SESSION_DAY_CHOICES)) ?? d.sessionDays,
    adminSessionDays: num(v[RULE_KEYS.adminSessionDays], among(SESSION_DAY_CHOICES)) ?? d.adminSessionDays,
    lockAttempts: num(v[RULE_KEYS.lockAttempts], among(LOCK_ATTEMPT_CHOICES)) ?? d.lockAttempts,
    lockMinutes: num(v[RULE_KEYS.lockMinutes], among(LOCK_MINUTE_CHOICES)) ?? d.lockMinutes,
    codeMinutes: num(v[RULE_KEYS.codeMinutes], among(CODE_MINUTE_CHOICES)) ?? d.codeMinutes,
    passwordMin: num(v[RULE_KEYS.passwordMin], among(PASSWORD_MIN_CHOICES)) ?? d.passwordMin,
    tardyWarnAt: num(v[RULE_KEYS.tardyWarnAt], among(TARDY_WARN_CHOICES)) ?? d.tardyWarnAt,
    termSummer: num(v[RULE_KEYS.termSummer], month) ?? d.termSummer,
    termFall: num(v[RULE_KEYS.termFall], month) ?? d.termFall,
    overtimeAfter: num(v[RULE_KEYS.overtimeAfter], among(OVERTIME_CHOICES)) ?? d.overtimeAfter,
    lateOpensBefore: num(v[RULE_KEYS.lateOpensBefore], among(LATE_OPENS_BEFORE_CHOICES)) ?? d.lateOpensBefore,
    lateOpensAfter: num(v[RULE_KEYS.lateOpensAfter], among(LATE_OPENS_AFTER_CHOICES)) ?? d.lateOpensAfter,
    runLateMax: num(v[RULE_KEYS.runLateMax], among(RUN_LATE_MAX_CHOICES)) ?? d.runLateMax,
    checklistKeepDays: num(v[RULE_KEYS.checklistKeepDays], among(CHECKLIST_KEEP_CHOICES)) ?? d.checklistKeepDays,
    undoHours: num(v[RULE_KEYS.undoHours], among(UNDO_HOUR_CHOICES)) ?? d.undoHours,
    changesDay: num(v[RULE_KEYS.changesDay], (n) => Number.isInteger(n) && n >= 0 && n <= 6) ?? d.changesDay,
    changesHour: num(v[RULE_KEYS.changesHour], (n) => Number.isInteger(n) && n >= 0 && n <= 23) ?? d.changesHour,
    quietFrom: num(v[RULE_KEYS.quietFrom], (n) => Number.isInteger(n) && n >= 0 && n <= 23) ?? d.quietFrom,
    quietTo: num(v[RULE_KEYS.quietTo], (n) => Number.isInteger(n) && n >= 0 && n <= 23) ?? d.quietTo,
    gameStart: num(v[RULE_KEYS.gameStart], among(GAME_TIME_CHOICES)) ?? d.gameStart,
    gameOnAir: num(v[RULE_KEYS.gameOnAir], among(GAME_TIME_CHOICES)) ?? d.gameOnAir,
    gameEnd: num(v[RULE_KEYS.gameEnd], among(GAME_TIME_CHOICES)) ?? d.gameEnd,
  };
}

const holder = globalThis as unknown as { __RULES?: Rules };
export const rules = (): Rules => holder.__RULES ?? DEFAULT_RULES;
export function setRules(r: Rules) {
  holder.__RULES = r;
}

/** A shift's pay in cents as units: pay ÷ the unit's dollars, to the cent. */
export const toUnits = (cents: number) => Math.round((cents / 100 / rules().unitDollars) * 100) / 100;

/**
 * Whether a shift starting at `startsAt` is too close to release at `now` (both department-local
 * "YYYY-MM-DD HH:MM:SS"): it starts within `cutoffHours` hours. 0 hours = no cutoff.
 */
export function tooLateToRelease(startsAt: string, now: string, cutoffHours: number) {
  if (cutoffHours <= 0) return false;
  const ms = (t: string) => Date.parse(`${t.replace(" ", "T")}Z`);
  return ms(startsAt) - ms(now) < cutoffHours * 3600_000;
}
