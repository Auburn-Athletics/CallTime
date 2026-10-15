import { hoursBetween } from "@/lib/time";

// When someone has probably forgotten to clock out: still on the clock half an
// hour after their shift ended, or (with no shift) twelve hours after clocking in.

export const CLOCK_OUT_GRACE_MINUTES = 30;
export const NO_SHIFT_LIMIT_HOURS = 12;

export function forgotClockOut(p: { clockIn: string; clockOut: string | null; shiftEnd: string | null }, now: string) {
  if (p.clockOut) return false;
  if (p.shiftEnd) return hoursBetween(p.shiftEnd, now) * 60 >= CLOCK_OUT_GRACE_MINUTES;
  return hoursBetween(p.clockIn, now) >= NO_SHIFT_LIMIT_HOURS;
}

/** A clock-in's breaks (Jake, 2026-10-15): finished ones, and one going on now. */
type WithBreaks = { clockIn: string; clockOut: string | null; breakSeconds?: number | null; breakStartedAt?: string | null };

/** Seconds of break up to `now`, counting a break still going on. */
export function breakSecondsOf(p: WithBreaks, now: string) {
  const ongoing = p.breakStartedAt && !p.clockOut ? Math.max(0, Math.round(hoursBetween(p.breakStartedAt, now) * 3600)) : 0;
  return (p.breakSeconds ?? 0) + ongoing;
}

/** Hours worked: clock in to clock out (or `now` while on the clock), minus breaks. */
export function workedHours(p: WithBreaks, now: string) {
  const end = p.clockOut ?? now;
  return Math.max(0, hoursBetween(p.clockIn, end) - breakSecondsOf(p, end) / 3600);
}

/** What ending a break at `at` saves: its seconds added to the total, and no break going on. */
export function endBreakAt(p: WithBreaks, at: string) {
  return { breakSeconds: breakSecondsOf({ ...p, clockOut: null }, at), breakStartedAt: null };
}
