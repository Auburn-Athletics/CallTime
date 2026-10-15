import { today } from "@/lib/time";

/**
 * The 3 months Availability Due Dates lists (Jake, 2026-10-15): the next months
 * still waiting on availability. A month drops off the day after its due date
 * (or once it starts, with no date), and the next month joins the list.
 */
export function dueMonths(dates: Record<string, string>, day = today()) {
  const thisMonth = day.slice(0, 7);
  const start = new Date(`${thisMonth}-01T00:00:00Z`);
  const months: string[] = [];
  for (let i = 0; months.length < 3 && i < 36; i++) {
    const d = new Date(start);
    d.setUTCMonth(d.getUTCMonth() + i);
    const m = d.toISOString().slice(0, 7);
    if (dates[m] ? dates[m] >= day : m > thisMonth) months.push(m);
  }
  return months;
}
