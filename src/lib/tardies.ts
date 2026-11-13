// Tardies (Jake, 2026-11-13): a clock-in 2 to 10 minutes after the shift's call time, the same
// range as the Late Clock-Ins report (Admin settings › Scheduling › Late Clock-Ins). At 3 in a
// semester the employee and the administrators are warned, and again at 6, 9 and so on.
// Nothing here is server-only, so the tests and the pages share it.

/** A warning goes out at every multiple of this many tardies in a semester. */
export const TARDY_WARN_AT = 3;

export type Term = { label: string; from: string; end: string };

/** The semester `day` (YYYY-MM-DD) falls in: Spring Jan–May, Summer Jun–Jul, Fall Aug–Dec. `end` is the day after it ends. */
export function termOf(day: string): Term {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  if (month <= 5) return { label: `Spring ${year}`, from: `${year}-01-01`, end: `${year}-06-01` };
  if (month <= 7) return { label: `Summer ${year}`, from: `${year}-06-01`, end: `${year}-08-01` };
  return { label: `Fall ${year}`, from: `${year}-08-01`, end: `${year + 1}-01-01` };
}

/** Whether being `minutes` late is a tardy, in the department's Late Clock-Ins range (to = null: no upper limit). */
export const isTardy = (minutes: number, range: { from: number; to: number | null }) =>
  minutes >= range.from && (range.to === null || minutes <= range.to);

/** Whether reaching `count` tardies sends a warning: 3, 6, 9… */
export const warnsAt = (count: number) => count > 0 && count % TARDY_WARN_AT === 0;
