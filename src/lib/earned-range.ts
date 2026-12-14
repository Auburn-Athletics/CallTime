import { periodAfter, periodBefore, periodStartFor } from "@/lib/pay-period";
import type { PeriodLength } from "@/lib/rules";
import { addDays } from "@/lib/time";

// What I've Earned (Jake, 2026-12-13): which days of a student's pay can they see. Pure date rules, no database.
// A day is open to them only when its whole pay period has ended, is closed (Payroll › Pay Period › Close Pay
// Period, which an administrator does once payroll is sent), and every time sheet in it is confirmed
// (src/lib/earned.ts checks that last part).

export type EarnedView = "period" | "month" | "ytd" | "custom";
export const EARNED_VIEWS: { id: EarnedView; label: string }[] = [
  { id: "period", label: "Pay Period" },
  { id: "month", label: "Month" },
  { id: "ytd", label: "Year to Date" },
  { id: "custom", label: "Pick Dates" },
];

/** A pay period: first day, last day, and the first day of the next one. */
export type Period = { from: string; to: string; end: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
/** The longest span "Pick Dates" covers, so one page never adds up years of pay. */
export const MAX_SPAN_DAYS = 731;

const periodAt = (from: string, length: PeriodLength): Period => {
  const end = periodAfter(from, length);
  return { from, to: addDays(end, -1), end };
};

/**
 * Pay periods that are closed: the last day of each is on or before the closed-through day, and has passed.
 * Newest first, at most `limit`.
 */
export function closedPeriods(opts: { closedThrough: string | null; today: string; anchor: string; length: PeriodLength; limit?: number }): Period[] {
  const { closedThrough, today, anchor, length, limit = 30 } = opts;
  if (!closedThrough) return [];
  const out: Period[] = [];
  let from = periodBefore(periodStartFor(today, anchor, length), anchor, length);
  for (let guard = 0; guard < 400 && out.length < limit; guard++) {
    const p = periodAt(from, length);
    if (p.to <= closedThrough && p.to < today) out.push(p);
    from = periodBefore(from, anchor, length);
  }
  return out;
}

/** The first and last day (inclusive) a picked view asks for, or null when what was picked isn't a usable range. */
export function askedRange(
  view: EarnedView,
  ask: { start?: string; month?: string; from?: string; to?: string },
  ctx: { today: string; anchor: string; length: PeriodLength; latest: Period | null },
): { from: string; to: string } | null {
  if (view === "period") {
    const p = ask.start && DAY.test(ask.start) ? periodAt(periodStartFor(ask.start, ctx.anchor, ctx.length), ctx.length) : ctx.latest;
    return p ? { from: p.from, to: p.to } : null;
  }
  if (view === "month") {
    const m = ask.month && MONTH.test(ask.month) ? ask.month : ctx.today.slice(0, 7);
    const from = `${m}-01`;
    const next = new Date(`${from}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return { from, to: addDays(next.toISOString().slice(0, 10), -1) };
  }
  if (view === "ytd") return { from: `${ctx.today.slice(0, 4)}-01-01`, to: ctx.today };
  if (!ask.from || !ask.to || !DAY.test(ask.from) || !DAY.test(ask.to) || ask.from > ask.to) return null;
  const from = ask.to > addDays(ask.from, MAX_SPAN_DAYS) ? addDays(ask.to, -MAX_SPAN_DAYS) : ask.from;
  return { from, to: ask.to };
}

/**
 * The pay periods that touch [from, to] and are open to the student, cut to the range, with adjoining ones joined
 * so one lookup covers each run. `open` says whether a closed period's time sheets are all confirmed. Each segment's
 * `end` is the first day after it (the way pay lookups take a range).
 */
export function openSegments(range: { from: string; to: string }, closed: Period[], open: (p: Period) => boolean): { from: string; end: string }[] {
  const segs: { from: string; end: string }[] = [];
  for (const p of [...closed].sort((a, b) => a.from.localeCompare(b.from))) {
    if (p.to < range.from || p.from > range.to || !open(p)) continue;
    const from = p.from > range.from ? p.from : range.from;
    const lastDay = p.to < range.to ? p.to : range.to;
    const end = addDays(lastDay, 1);
    const prev = segs[segs.length - 1];
    if (prev && prev.end === from) prev.end = end;
    else segs.push({ from, end });
  }
  return segs;
}
