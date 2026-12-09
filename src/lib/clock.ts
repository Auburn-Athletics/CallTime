import { hoursBetween, instantAt } from "@/lib/time";
import { rules } from "@/lib/rules";

// When someone has probably forgotten to clock out: still on the clock a while after their shift ended
// (30 minutes unless Admin settings › Scheduling says otherwise), or, with no shift, some hours after
// clocking in (12 by default; Jake, 2026-11-01).

export function forgotClockOut(p: { clockIn: string; clockOut: string | null; shiftEnd: string | null }, now: string) {
  if (p.clockOut) return false;
  if (p.shiftEnd) return hoursBetween(p.shiftEnd, now) * 60 >= rules().clockOutGrace;
  return hoursBetween(p.clockIn, now) >= rules().noShiftLimit;
}

/**
 * A clock-in's breaks (Jake, 2026-10-15): finished ones, and one going on now. The offsets, when recorded, say which
 * pass of the repeated hour the times were on the night clocks fall back (migration 0063).
 */
type WithBreaks = {
  clockIn: string;
  clockOut: string | null;
  breakSeconds?: number | null;
  breakStartedAt?: string | null;
  clockInOffset?: number | null;
  clockOutOffset?: number | null;
};

/** Seconds of break up to `now`, counting a break still going on. */
export function breakSecondsOf(p: WithBreaks, now: string) {
  const ongoing = p.breakStartedAt && !p.clockOut ? Math.max(0, Math.round(hoursBetween(p.breakStartedAt, now) * 3600)) : 0;
  return (p.breakSeconds ?? 0) + ongoing;
}

/** Hours worked: clock in to clock out (or `now` while on the clock), minus breaks. */
export function workedHours(p: WithBreaks, now: string) {
  const end = p.clockOut ?? now;
  const span = (instantAt(end, p.clockOut ? p.clockOutOffset : null) - instantAt(p.clockIn, p.clockInOffset)) / 3_600_000;
  return Math.max(0, span - breakSecondsOf(p, end) / 3600);
}

/**
 * Whole minutes worked. Every page adds these up instead of the exact hours, so a total always equals the rows above
 * it and reads the same everywhere (Dec 7 list, Jake: confirm Time Clock numbers match on all pages).
 */
export function workedMinutes(p: WithBreaks, now: string) {
  return Math.round(workedHours(p, now) * 60);
}

/** What ending a break at `at` saves: its seconds added to the total, and no break going on. */
export function endBreakAt(p: WithBreaks, at: string) {
  return { breakSeconds: breakSecondsOf({ ...p, clockOut: null }, at), breakStartedAt: null };
}

/** Running Late (Jake, 2026-11-17): the choices, in minutes. */
const RUNNING_LATE_ALL = [5, 10, 15, 30, 45, 60, 90] as const;
/** The Running Late choices up to the longest Admin settings allows (an hour unless changed). */
export const runningLateChoices = (): number[] => RUNNING_LATE_ALL.filter((m) => m <= rules().runLateMax);
/** Running Late opens this many minutes before a shift starts, and stays open this many after it starts (Admin settings › Scheduling › Late Clock-Ins). */
export const lateOpensBefore = () => rules().lateOpensBefore;
export const lateOpenAfter = () => rules().lateOpensAfter;
