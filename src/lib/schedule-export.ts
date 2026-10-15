import "server-only";
import { listEvents, listPeople, listShowTypes, type EventWithShifts } from "@/lib/data";
import { allows, parseFilter } from "@/lib/schedule-filter";
import { addDays, formatDay, formatShortDay, hoursBetween, today, weekStart } from "@/lib/time";

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export type ExportShift = EventWithShifts["shifts"][number] & { state: "Published" | "Not published" | "Open shift" | "Open" };
export type ExportGame = Omit<EventWithShifts, "shifts"> & { showTypeName: string | null; shifts: ExportShift[] };

/**
 * The games and shifts the Schedule is showing, for Tools › Save as PDF and
 * Export Schedule (Jake, 2026-10-15): the same dates (`to` is the day after
 * the last), show type and position filter (?f=) and employee (?person=).
 */
export async function scheduleForExport(params: URLSearchParams) {
  const fromParam = params.get("from");
  const toParam = params.get("to");
  const from = isDay(fromParam) ? fromParam : weekStart(today());
  const to = isDay(toParam) && toParam > from ? toParam : addDays(from, 7);
  const filter = parseFilter(params.get("f") ?? undefined);
  const personId = Number(params.get("person")) || null;
  const [events, showTypes, people] = await Promise.all([listEvents(from, to), listShowTypes(), personId ? listPeople() : []]);
  const typeName = new Map(showTypes.map((t) => [t.id, t.name]));
  const focus = people.find((p) => p.id === personId) ?? null;
  const games: ExportGame[] = events
    .filter((e) => allows(filter, e.showTypeId))
    .map((e) => ({
      ...e,
      showTypeName: e.showTypeId ? (typeName.get(e.showTypeId) ?? null) : null,
      shifts: e.shifts
        .filter((s) => allows(filter, e.showTypeId, s.positionId) && (!focus || s.personId === focus.id))
        .map((s) => ({
          ...s,
          state: (s.personId ? (s.publishedAt ? "Published" : "Not published") : s.pickup ? "Open shift" : "Open") as ExportShift["state"],
        })),
    }))
    .filter((e) => e.shifts.length > 0 || (!focus && filter?.get(e.showTypeId!) === "all") || (!focus && !filter))
    .sort((a, b) => a.callTime.localeCompare(b.callTime) || a.title.localeCompare(b.title));
  const last = addDays(to, -1);
  const range =
    from === last
      ? formatDay(`${from} 00:00:00`)
      : `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${last} 00:00:00`)}, ${last.slice(0, 4)}`;
  const narrowed = [
    filter &&
      `Show types: ${showTypes
        .filter((t) => filter.has(t.id))
        .map((t) => t.name)
        .join(", ")}`,
    focus && `Only ${focus.firstName} ${focus.lastName}'s shifts`,
  ].filter((x): x is string => !!x);
  return { from, last, range, narrowed, games, hours: (s: { startsAt: string; endsAt: string }) => hoursBetween(s.startsAt, s.endsAt) };
}
