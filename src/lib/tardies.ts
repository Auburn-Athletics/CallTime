// Tardies (Jake, 2026-11-13): a clock-in 2 to 10 minutes after the shift's call time, the same
// range as the Late Clock-Ins report (Admin settings › Scheduling › Late Clock-Ins). At 3 in a
// semester the employee and the administrators are warned, and again at 6, 9 and so on.
// Nothing here is server-only, so the tests and the pages share it.

import { rules } from "@/lib/rules";

/** A warning goes out at every multiple of this many tardies in a semester (Admin settings › Scheduling › Tardy Warnings). */
export const tardyWarnAt = () => rules().tardyWarnAt;

export type Term = { label: string; from: string; end: string };

/** The semester `day` (YYYY-MM-DD) falls in: Spring from January, Summer and Fall from the months Admin settings says (June and August unless changed). `end` is the day after it ends. */
export function termOf(day: string): Term {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  const { termSummer, termFall } = rules();
  const first = (m: number) => `${year}-${String(m).padStart(2, "0")}-01`;
  if (month < termSummer) return { label: `Spring ${year}`, from: `${year}-01-01`, end: first(termSummer) };
  if (month < termFall) return { label: `Summer ${year}`, from: first(termSummer), end: first(termFall) };
  return { label: `Fall ${year}`, from: first(termFall), end: `${year + 1}-01-01` };
}

/** Whether being `minutes` late is a tardy, in the department's Late Clock-Ins range (to = null: no upper limit). */
export const isTardy = (minutes: number, range: { from: number; to: number | null }) =>
  minutes >= range.from && (range.to === null || minutes <= range.to);

/** Whether reaching `count` tardies sends a warning: 3, 6, 9… (or whatever the department set). */
export const warnsAt = (count: number) => count > 0 && count % tardyWarnAt() === 0;
