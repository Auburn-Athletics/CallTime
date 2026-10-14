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
