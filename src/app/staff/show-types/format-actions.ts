"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { listPositions, SHOW_FORMATS_KEY, showFormats } from "@/lib/data";
import { inDepartment } from "@/lib/department";
import { requireRole } from "@/lib/permissions";
import { setSettings } from "@/lib/settings";
import { FORMAT_NAME_MAX, MAX_FORMATS, type ShowFormat } from "@/lib/show-formats";

// Show Formats (Jake, 2026-11-26): smaller named crews a show type can use instead of its usual positions (PCR-C).

type Result = { error?: string; ok?: string } | null;

/**
 * Saves one show type's formats: "count" formats, each with "name-<n>", the sports it's offered for as "sport-<n>"
 * (any number, none = every game), and its positions as "pos-<n>-<positionId>" with "num-<n>-<positionId>" of each.
 * Saving none turns formats off for the show type.
 */
export async function saveShowFormats(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const showTypeId = Number(form.get("showTypeId"));
  const db = await getDb();
  const [type] = await db
    .select({ name: showTypes.name })
    .from(showTypes)
    .where(and(eq(showTypes.id, showTypeId), await inDepartment(showTypes.departmentId)));
  if (!type) return { error: "That show type no longer exists." };
  const count = Number(form.get("count"));
  if (!Number.isInteger(count) || count < 0 || count > MAX_FORMATS) return { error: `A show type can have up to ${MAX_FORMATS} formats.` };
  const known = (await listPositions()).map((p) => p.id);
  const formats: ShowFormat[] = [];
  for (let n = 1; n <= count; n++) {
    const name = String(form.get(`name-${n}`) ?? "").trim();
    if (!name) return { error: `Give format ${n} a name.` };
    if (name.length > FORMAT_NAME_MAX) return { error: `Keep format names to ${FORMAT_NAME_MAX} characters.` };
    if (formats.some((f) => f.name.toLowerCase() === name.toLowerCase())) return { error: `Two formats are called ${name}.` };
    const sports = [
      ...new Set(
        form
          .getAll(`sport-${n}`)
          .map((s) => String(s).trim().slice(0, 40))
          .filter(Boolean),
      ),
    ];
    const positions = known
      .filter((pid) => form.get(`pos-${n}-${pid}`) === "on")
      .map((positionId) => {
        const c = Number(form.get(`num-${n}-${positionId}`));
        return { positionId, count: Number.isInteger(c) ? Math.min(30, Math.max(1, c)) : 1 };
      });
    if (!positions.length) return { error: `Check at least one position for ${name}.` };
    formats.push({ name, sports, positions });
  }
  const map = await showFormats();
  map[showTypeId] = formats;
  await setSettings({ [SHOW_FORMATS_KEY]: JSON.stringify(map) });
  await audit(
    "show_type.formats",
    formats.length ? `Saved Show Formats on ${type.name}: ${formats.map((f) => f.name).join(", ")}.` : `Turned off Show Formats on ${type.name}.`,
  );
  revalidatePath("/", "layout");
  return { ok: formats.length ? "Saved." : "Show Formats are off." };
}
