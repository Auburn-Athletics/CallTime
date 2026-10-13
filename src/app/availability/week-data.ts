import "server-only";
import type { DayEntry } from "@/components/availability-week";
import { occursOn, repeatLabel, repeatList } from "@/lib/availability";
import { getPerson, slotsBetween } from "@/lib/data";
import { addDays, formatTime, weekStart } from "@/lib/time";

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * One person's unavailable times for the Sunday–Saturday week holding `date`:
 * their availability slots, plus whole days marked off or on approved leave.
 */
export async function availabilityWeek(personId: number, date: string | undefined, today: string) {
  const start = weekStart(isDay(date) ? date! : today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const [person, slots, allSlots] = await Promise.all([getPerson(personId), slotsBetween(days[0], addDays(days[6], 1), personId), slotsBetween(today, "9999-12-31", personId)]);
  const entries: Record<string, DayEntry[]> = {};
  for (const d of days) {
    const list: DayEntry[] = [];
    for (const u of person?.unavailable.filter((u) => u.day === d) ?? []) {
      list.push({ kind: "day", key: `u${u.id}`, label: u.leaveRequestId ? "On leave" : `Unavailable all day${u.reason ? ` · ${u.reason}` : ""}` });
    }
    for (const s of slots.filter((s) => occursOn(s, d))) {
      list.push({
        kind: "slot",
        key: `s${s.id}`,
        label: s.startTime && s.endTime ? `${formatTime(`${d} ${s.startTime}:00`)} – ${formatTime(`${d} ${s.endTime}:00`)}` : "All day",
        repeat: repeatLabel(s),
        slot: { id: s.id, startDay: s.startDay, startTime: s.startTime, endTime: s.endTime, repeatDays: repeatList(s), untilDay: s.untilDay, notes: s.notes },
      });
    }
    entries[d] = list;
  }
  // Repeating times that are still going, for the summary under the week.
  const repeating = allSlots
    .filter((s) => repeatList(s).length)
    .map((s) => ({
      id: s.id,
      time: s.startTime && s.endTime ? `${formatTime(`2000-01-01 ${s.startTime}:00`)} – ${formatTime(`2000-01-01 ${s.endTime}:00`)}` : "All day",
      repeat: repeatLabel(s),
      notes: s.notes,
    }));
  return { person, days, entries, repeating, prev: addDays(start, -7), next: addDays(start, 7) };
}
