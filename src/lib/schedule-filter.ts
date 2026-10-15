// The schedule's show type and position filter, kept in the URL as ?f=.
// "1,3:4.7" means: show type 1 with all its positions, and show type 3 with
// only positions 4 and 7. No ?f= means everything.

export type ScheduleFilter = Map<number, number[] | "all">;

export function parseFilter(raw?: string): ScheduleFilter | null {
  if (!raw) return null;
  const filter: ScheduleFilter = new Map();
  for (const part of raw.split(",")) {
    const [type, positions] = part.split(":");
    const id = Number(type);
    if (!Number.isInteger(id) || id <= 0) continue;
    const ids = (positions ?? "")
      .split(".")
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0);
    filter.set(id, positions === undefined ? "all" : ids);
  }
  return filter;
}

export function formatFilter(filter: ScheduleFilter): string {
  return [...filter].map(([id, positions]) => (positions === "all" ? String(id) : `${id}:${positions.join(".")}`)).join(",");
}

/** Whether a shift on a game of this show type, for this position, passes the filter. */
export function allows(filter: ScheduleFilter | null, showTypeId: number | null, positionId?: number): boolean {
  if (!filter) return true;
  const positions = showTypeId == null ? undefined : filter.get(showTypeId);
  if (!positions) return false;
  return positions === "all" || positionId === undefined || positions.includes(positionId);
}
