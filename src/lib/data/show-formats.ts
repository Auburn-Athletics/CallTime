import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { cleanShowFormats, defaultShowFormats, type ShowFormatMap } from "@/lib/show-formats";
import { listPositions, listShowTypes } from "./catalog";

/** Where Staff › Show Types saves the Show Formats: {"<showTypeId>": [{"name", "sports": string[], "positions": [{positionId, count}]}]}. */
export const SHOW_FORMATS_KEY = "showFormats";

/**
 * Show Formats (Jake, 2026-11-26), for this department's show types. Until an administrator saves a show type's
 * formats, a digital show type gets PCR-C (Director, 2 Cameras, EIC, Bug Op for Baseball and Softball), matched to
 * positions by name. Positions deleted since are left out, and a format left with none is dropped.
 */
export async function showFormats(): Promise<ShowFormatMap> {
  const db = await getDb();
  const [[row], showTypes, positions] = await Promise.all([
    db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [SHOW_FORMATS_KEY])),
    listShowTypes(),
    listPositions(),
  ]);
  let map: ShowFormatMap | null = null;
  if (row) {
    try {
      map = cleanShowFormats(JSON.parse(row.value));
    } catch {
      // Unreadable: fall back to the starting formats below.
    }
  }
  const starting = defaultShowFormats(showTypes, positions);
  if (!map) return starting;
  const places = new Set(positions.map((p) => p.id));
  const out: ShowFormatMap = {};
  for (const t of showTypes) {
    // A show type saved since (even with no formats left) keeps what was saved; one never saved gets the starting format.
    const f = map[t.id];
    if (f) out[t.id] = f.map((x) => ({ ...x, positions: x.positions.filter((p) => places.has(p.positionId)) })).filter((x) => x.positions.length);
    else if (starting[t.id]) out[t.id] = starting[t.id];
  }
  return out;
}
