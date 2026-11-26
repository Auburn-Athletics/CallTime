import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { cleanShowLevels, defaultShowLevels, type ShowLevelMap } from "@/lib/show-levels";
import { listPositions, listShowTypes } from "./catalog";

/** Where Staff › Show Types saves the Show Levels: {"<showTypeId>": {"levels": number[][], "defaultLevel": number}}. */
export const SHOW_LEVELS_KEY = "showLevels";

/**
 * Show Levels (Jake, 2026-11-26), for this department's show types. Until an administrator saves a show type's
 * levels, a linear show type gets Jake's starting levels, matched to positions by name. Show types and positions deleted since
 * the levels were saved are left out.
 */
export async function showLevels(): Promise<ShowLevelMap> {
  const db = await getDb();
  const [[row], showTypes, positions] = await Promise.all([
    db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [SHOW_LEVELS_KEY])),
    listShowTypes(),
    listPositions(),
  ]);
  let map: ShowLevelMap | null = null;
  if (row) {
    try {
      map = cleanShowLevels(JSON.parse(row.value));
    } catch {
      // Unreadable: fall back to the starting levels below.
    }
  }
  const starting = defaultShowLevels(showTypes, positions);
  if (!map) return starting;
  const places = new Set(positions.map((p) => p.id));
  const out: ShowLevelMap = {};
  for (const t of showTypes) {
    // A show type saved since (even with its levels turned off) keeps what was saved; one never saved gets the starting levels.
    const l = map[t.id];
    if (l) out[t.id] = { ...l, levels: l.levels.map((ids) => ids.filter((id) => places.has(id))) };
    else if (starting[t.id]) out[t.id] = starting[t.id];
  }
  return out;
}
