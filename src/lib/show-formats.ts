// Show Formats (Jake, 2026-11-26): "for digital baseball and softball games ... select a PCR-C show. This would then
// only select a Director, 2 cameras, EIC and Bug Op for positions." A format is a named, smaller crew a show type can
// use instead of its usual positions, optionally only for some of its sports. Unlike a Show Level, which takes
// positions away, a format lists exactly the positions (and how many of each) the crew gets. Set per show type on
// Staff › Show Types. Pure, so the New Game form and the server agree.

/** One format: its name, the sports it's offered for (none = every game), and exactly the positions it needs. */
export type ShowFormat = { name: string; sports: string[]; positions: { positionId: number; count: number }[] };
/** Every show type's formats, by show type id. A show type missing here (or with none) has no format picker. */
export type ShowFormatMap = Record<number, ShowFormat[]>;

export const MAX_FORMATS = 5;
export const FORMAT_NAME_MAX = 30;

/** Jake's starting format for digital show types, by position name. Each position lists the names it may go by, best first. */
const STARTING_FORMAT = {
  name: "PCR-C",
  sports: ["Baseball", "Softball"],
  positions: [
    { names: ["Director"], count: 1 },
    { names: ["Camera", "Camera Operator", "Cameras"], count: 2 },
    { names: ["EIC", "Engineer in Charge", "Engineer 1"], count: 1 },
    { names: ["Bug Op", "Bug Operator", "Bug"], count: 1 },
  ],
};

const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The starting PCR-C format, for each show type with "digital" in its name, matched to this department's positions by name. */
export function defaultShowFormats(showTypes: { id: number; name: string }[], positions: { id: number; name: string }[]): ShowFormatMap {
  const idOf = (names: string[]) => {
    for (const n of names) {
      const hit = positions.find((p) => nameKey(p.name) === nameKey(n));
      if (hit) return hit.id;
    }
    return undefined;
  };
  const picked = STARTING_FORMAT.positions.flatMap((p) => {
    const positionId = idOf(p.names);
    return positionId == null ? [] : [{ positionId, count: p.count }];
  });
  const map: ShowFormatMap = {};
  if (!picked.length) return map;
  for (const t of showTypes)
    if (/digital/i.test(t.name))
      map[t.id] = [{ name: STARTING_FORMAT.name, sports: [...STARTING_FORMAT.sports], positions: picked.map((p) => ({ ...p })) }];
  return map;
}

/** Saved formats as read back: anything malformed is dropped, names are trimmed and unique, counts are 1 to 30. */
export function cleanShowFormats(raw: unknown): ShowFormatMap {
  const map: ShowFormatMap = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return map;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const showTypeId = Number(key);
    if (!Number.isInteger(showTypeId) || showTypeId <= 0 || !Array.isArray(value)) continue;
    const out: ShowFormat[] = [];
    for (const f of value) {
      if (out.length >= MAX_FORMATS || !f || typeof f !== "object") continue;
      const v = f as { name?: unknown; sports?: unknown; positions?: unknown };
      const name = typeof v.name === "string" ? v.name.trim().slice(0, FORMAT_NAME_MAX) : "";
      if (!name || out.some((o) => o.name.toLowerCase() === name.toLowerCase())) continue;
      const sports = [
        ...new Set((Array.isArray(v.sports) ? v.sports : []).filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim())),
      ];
      const positions: ShowFormat["positions"] = [];
      for (const p of Array.isArray(v.positions) ? v.positions : []) {
        const positionId = Number((p as { positionId?: unknown })?.positionId);
        const count = Number((p as { count?: unknown })?.count);
        if (!Number.isInteger(positionId) || positionId <= 0 || positions.some((x) => x.positionId === positionId)) continue;
        positions.push({ positionId, count: Number.isInteger(count) ? Math.min(30, Math.max(1, count)) : 1 });
      }
      if (positions.length) out.push({ name, sports, positions });
    }
    map[showTypeId] = out;
  }
  return map;
}

/**
 * The formats a crew can use. A format limited to some sports is offered when the game's sport is one of them; on
 * a show type without sports there's no sport to check, so every format is offered and the scheduler picks.
 */
export function formatsFor(
  map: ShowFormatMap,
  showTypeId: number | null | undefined,
  sport: string | null | undefined,
  hasSports: boolean,
): ShowFormat[] {
  const all = showTypeId == null ? [] : (map[showTypeId] ?? []);
  if (!hasSports) return all;
  const s = (sport ?? "").trim().toLowerCase();
  return all.filter((f) => !f.sports.length || (!!s && f.sports.some((x) => x.toLowerCase() === s)));
}

/** A format picked on a form, by name: one this crew can use, or null (the usual crew). */
export function pickedFormat(
  map: ShowFormatMap,
  showTypeId: number | null | undefined,
  sport: string | null | undefined,
  hasSports: boolean,
  raw: unknown,
): ShowFormat | null {
  const want = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!want) return null;
  return formatsFor(map, showTypeId, sport, hasSports).find((f) => f.name.toLowerCase() === want) ?? null;
}

/** "Director, Camera ×2, EIC, Bug Op": what a format's crew is, for labels. */
export function formatCrewLabel(format: ShowFormat, nameOf: (positionId: number) => string | undefined): string {
  return format.positions.flatMap((p) => (nameOf(p.positionId) ? [`${nameOf(p.positionId)}${p.count > 1 ? ` ×${p.count}` : ""}`] : [])).join(", ");
}
