import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import { cleanRules, defaultCallRules, type CallRule, type CallRules } from "@/lib/call-rules";
import { listPositions, listShowTypes } from "./catalog";

/** Where Admin settings › Scheduling › Call Times saves the rules: {"on": boolean, "rules": CallRule[]}. */
export const CALL_RULES_KEY = "callTimeRules";

/**
 * The Call Time Rules (Jake, 2026-11-24). Until an administrator saves them, Jake's starting rules matched to
 * this department's show types and positions by name, turned on. `saved` is false until then.
 */
export async function callRules(): Promise<CallRules & { saved: boolean }> {
  const db = await getDb();
  const [[row], showTypes, positions] = await Promise.all([
    db
      .select()
      .from(appSettings)
      .where(inArray(appSettings.key, [CALL_RULES_KEY])),
    listShowTypes(),
    listPositions(),
  ]);
  if (row) {
    try {
      const saved = JSON.parse(row.value) as { on?: unknown; rules?: unknown };
      return { on: saved.on !== false, rules: withoutDeleted(cleanRules(saved.rules), showTypes, positions), saved: true };
    } catch {
      // Unreadable: fall back to the starting rules below.
    }
  }
  return { on: true, rules: defaultCallRules(showTypes, positions), saved: false };
}

/**
 * Leaves out show types and positions deleted since the rules were saved. A rule left with none of the ones it
 * named is dropped, so a rule for one deleted position never becomes a rule for everyone.
 */
function withoutDeleted(rules: CallRule[], showTypes: { id: number }[], positions: { id: number }[]): CallRule[] {
  const shows = new Set(showTypes.map((t) => t.id));
  const places = new Set(positions.map((p) => p.id));
  return rules.flatMap((r) => {
    const showTypeIds = r.showTypeIds.filter((id) => shows.has(id));
    const positionIds = r.positionIds.filter((id) => places.has(id));
    if ((r.showTypeIds.length && !showTypeIds.length) || (r.positionIds.length && !positionIds.length)) return [];
    return [{ ...r, showTypeIds, positionIds }];
  });
}

/** The rules to use on new shifts: none when Call Time Rules are off. */
export async function activeCallRules() {
  const r = await callRules();
  return r.on ? r.rules : [];
}
