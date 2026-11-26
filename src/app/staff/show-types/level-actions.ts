"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { listPositions, SHOW_LEVELS_KEY, showLevels } from "@/lib/data";
import { inDepartment } from "@/lib/department";
import { requireRole } from "@/lib/permissions";
import { setSettings } from "@/lib/settings";
import { MAX_LEVELS } from "@/lib/show-levels";

// Show Levels (Jake, 2026-11-26): which positions each level of a show type takes away, and the level new games start at.

type Result = { error?: string; ok?: string } | null;

/**
 * Saves one show type's levels: "count" levels, each taking away the positions checked as "take-<level>-<positionId>",
 * and "defaultLevel" for new games. "off" turns the show type's levels off (New Game stops asking).
 */
export async function saveShowLevels(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const showTypeId = Number(form.get("showTypeId"));
  const db = await getDb();
  const [type] = await db
    .select({ name: showTypes.name })
    .from(showTypes)
    .where(and(eq(showTypes.id, showTypeId), await inDepartment(showTypes.departmentId)));
  if (!type) return { error: "That show type no longer exists." };
  const map = await showLevels();
  if (form.get("off") === "1") {
    map[showTypeId] = { levels: [], defaultLevel: 0 };
    await setSettings({ [SHOW_LEVELS_KEY]: JSON.stringify(map) });
    await audit("show_type.levels", `Turned off Show Levels on ${type.name}.`);
    revalidatePath("/", "layout");
    return { ok: "Show Levels are off." };
  }
  const count = Number(form.get("count"));
  if (!Number.isInteger(count) || count < 1 || count > MAX_LEVELS) return { error: `A show type can have 1 to ${MAX_LEVELS} levels.` };
  const known = (await listPositions()).map((p) => p.id);
  const levels = Array.from({ length: count }, (_, i) => known.filter((pid) => form.get(`take-${i + 1}-${pid}`) === "on"));
  const defaultLevel = Number(form.get("defaultLevel"));
  if (!Number.isInteger(defaultLevel) || defaultLevel < 1 || defaultLevel > count) return { error: "Pick the level new games start at." };
  map[showTypeId] = { levels, defaultLevel };
  await setSettings({ [SHOW_LEVELS_KEY]: JSON.stringify(map) });
  await audit("show_type.levels", `Saved ${count} Show Levels on ${type.name}; new games start at Level ${defaultLevel}.`);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
