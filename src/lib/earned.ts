import "server-only";
import { periodTotals, type PeriodLine } from "@/app/payroll/pay-period/totals";
import { departmentForNew } from "@/lib/department";
import { punchesBetween } from "@/lib/data";
import { askedRange, closedPeriods, openSegments, type EarnedView, type Period } from "@/lib/earned-range";
import { features } from "@/lib/features";
import { lockedThrough } from "@/lib/payroll-rules";
import { rules } from "@/lib/rules";
import { payPeriodStart } from "@/lib/settings";
import { DEFAULT_PERIOD_START } from "@/lib/pay-period";
import { addDays, today } from "@/lib/time";

/**
 * What I've Earned (Jake, 2026-12-13): a student's own approved pay, once the pay period is done. Pay is shown for a
 * pay period only when it has ended, an administrator has closed it (Payroll › Pay Period), and every time sheet in
 * it is confirmed. Only the signed-in student's own lines are ever read.
 */
export type EarnedPeriod = Period & { lines: PeriodLine[]; cents: number; hours: number };
export type Earned = {
  /** Closed pay periods the student can pick from, newest first, with the ones still waiting on time sheets marked. */
  choices: (Period & { ready: boolean })[];
  range: { from: string; to: string } | null;
  periods: EarnedPeriod[];
  totalCents: number;
  totalHours: number;
  unpriced: number;
  /** Days of the asked range that stay hidden because their pay period isn't closed and confirmed yet. */
  hiddenDays: boolean;
};

/** Whether a student of this type sees What I've Earned at all: students only (TES, PSC and full-time staff don't). */
export const seesEarned = (p: { type: string | null }) => features().earnings && p.type === "student";

export async function earnedFor(
  personId: number,
  view: EarnedView,
  ask: { start?: string; month?: string; from?: string; to?: string },
): Promise<Earned> {
  const anchor = await payPeriodStart(DEFAULT_PERIOD_START);
  const length = rules().periodLength;
  const now = today();
  const through = await lockedThrough(await departmentForNew());
  const closed = closedPeriods({ closedThrough: through, today: now, anchor, length, limit: 120 });
  // Every time sheet in a closed period must be approved and clocked out, for everyone in the department.
  const unconfirmed = new Set<string>();
  if (features().clockIn && closed.length) {
    const oldest = closed[closed.length - 1].from;
    // "all": any unconfirmed time sheet in the department holds a period back; "own": only this student's does (Admin settings).
    const own = rules().earningsCheck === "own";
    for (const p of await punchesBetween(oldest, addDays(closed[0].to, 1), { includeOpen: true, personId: own ? personId : undefined })) {
      if (!p.clockOut || !p.approvedAt) unconfirmed.add(p.clockIn.slice(0, 10));
    }
  }
  const ready = (p: Period) => {
    for (let d = p.from; d <= p.to; d = addDays(d, 1)) if (unconfirmed.has(d)) return false;
    return true;
  };
  const choices = closed.slice(0, 26).map((p) => ({ ...p, ready: ready(p) }));
  const latest = choices.find((c) => c.ready) ?? null;
  const range = askedRange(view, ask, { today: now, anchor, length, latest });
  const empty: Earned = { choices, range, periods: [], totalCents: 0, totalHours: 0, unpriced: 0, hiddenDays: false };
  if (!range) return empty;

  const segments = openSegments(range, closed, ready);
  const periods: EarnedPeriod[] = [];
  for (const seg of segments) {
    const { lines } = await periodTotals(seg.from, seg.end, { personId });
    for (const p of closed.filter((c) => c.to >= seg.from && c.from < seg.end)) {
      const mine = lines.filter((l) => l.day >= p.from && l.day <= p.to && l.day >= seg.from && l.day < seg.end);
      periods.push({
        ...p,
        lines: mine,
        cents: mine.reduce((n, l) => n + (l.payCents ?? 0), 0),
        hours: mine.reduce((n, l) => n + l.hours, 0),
      });
    }
  }
  periods.sort((a, b) => b.from.localeCompare(a.from));
  const all = periods.flatMap((p) => p.lines);
  const shown = segments.reduce((n, s) => n + daysBetween(s.from, s.end), 0);
  return {
    ...empty,
    periods,
    totalCents: periods.reduce((n, p) => n + p.cents, 0),
    totalHours: periods.reduce((n, p) => n + p.hours, 0),
    unpriced: all.filter((l) => l.payCents == null).length,
    hiddenDays: shown < daysBetween(range.from, addDays(range.to, 1)),
  };
}

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
