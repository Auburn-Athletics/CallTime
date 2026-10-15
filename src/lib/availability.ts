import type { AvailabilitySlot } from "@/db/schema";
import { addDays, dateLocale } from "@/lib/time";

export const WEEKDAY_SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type Slot = Pick<AvailabilitySlot, "startDay" | "startTime" | "endTime" | "repeatDays" | "untilDay">;

export const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
export const repeatList = (s: Pick<Slot, "repeatDays">) => (s.repeatDays ? s.repeatDays.split(",").map(Number) : []);

/** Whether an unavailability slot falls on a day. */
export function occursOn(slot: Slot, day: string) {
  if (day < slot.startDay || (slot.untilDay && day > slot.untilDay)) return false;
  const days = repeatList(slot);
  return days.length ? days.includes(weekday(day)) : day === slot.startDay;
}

/**
 * Whether a slot overlaps a stretch of time ("YYYY-MM-DD HH:MM:SS" wall-clock
 * strings), checking every day the stretch touches.
 */
export function blocks(slot: Slot, startsAt: string, endsAt: string) {
  for (let d = startsAt.slice(0, 10); d <= endsAt.slice(0, 10); d = addDays(d, 1)) {
    if (!occursOn(slot, d)) continue;
    const from = slot.startTime ? `${d} ${slot.startTime}:00` : `${d} 00:00:00`;
    const to = slot.endTime ? `${d} ${slot.endTime}:00` : `${addDays(d, 1)} 00:00:00`;
    if (from < endsAt && to > startsAt) return true;
  }
  return false;
}

/** "Mon, Wed, Fri until Dec 12" style summary of how a slot repeats. */
export function repeatLabel(slot: Slot) {
  const days = repeatList(slot);
  if (!days.length) return "Does not repeat";
  const names = days.length === 7 ? "Every day" : `Every ${days.map((d) => WEEKDAY_NAMES[d].slice(0, 3)).join(", ")}`;
  if (!slot.untilDay) return names;
  const until = new Date(`${slot.untilDay}T00:00:00Z`).toLocaleDateString(dateLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${names} until ${until}`;
}
