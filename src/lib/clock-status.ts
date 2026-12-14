// One definition of "where is this crew member right now" for the Game Day Board and the Time Clock, so the two
// pages count from the same data (Dec 13 list, Jake: the board said 0 on the clock and 3 missing while the Time
// Clock said 1 and 5, and full-timers who were clocked in showed "no clock-in"). Pure, so a test can check it.

export type ClockStatus = "salaried" | "in" | "out" | "late-missing" | "due" | "running-late" | "no_show" | "excused" | "open";

export type ClockShift = {
  id: number;
  personId: number | null;
  startsAt: string;
  attendance?: "no_show" | "excused" | null;
  runningLateMinutes?: number | null;
  runningLateAt?: string | null;
};

export type ClockPunch = { shiftId: number | null; personId: number; clockOut: string | null };

/** What the status needs to know about a day's clock-ins and the people who never clock in. */
export function clockContext<P extends ClockPunch>(punches: P[], fullTime: Set<number>) {
  return {
    /** The clock-in for each shift it was made for. */
    punchOf: new Map(punches.filter((p) => p.shiftId).map((p) => [p.shiftId!, p])),
    /** Everyone with a clock-in still open, whatever shift it's for (or none). */
    onClockIds: new Set(punches.filter((p) => !p.clockOut).map((p) => p.personId)),
    fullTime,
  };
}
export type ClockContext = ReturnType<typeof clockContext<ClockPunch>>;

/**
 * The shift's status. A clock-in always wins: full-time staff don't have to clock in, but one who did is "in".
 * Someone on the clock under another shift (or none) isn't missing from this one either.
 */
export function clockStatus(shift: ClockShift, ctx: ClockContext, now: string): ClockStatus {
  if (!shift.personId) return "open";
  const punch = ctx.punchOf.get(shift.id);
  const state = punch ? (punch.clockOut ? "out" : "in") : null;
  if (ctx.fullTime.has(shift.personId)) return state ?? "salaried";
  if (shift.attendance) return shift.attendance;
  if (state) return state;
  if (ctx.onClockIds.has(shift.personId)) return "in";
  if (shift.runningLateMinutes && shift.runningLateAt) return "running-late";
  return shift.startsAt <= now ? "late-missing" : "due";
}

/** Whether this person should be clocked in right now and isn't: the board's Missing count and the Time Clock's "Should be clocked in" list. */
export const shouldBeClockedIn = (status: ClockStatus, shift: Pick<ClockShift, "startsAt">, now: string) =>
  status === "late-missing" || (status === "running-late" && shift.startsAt <= now);
