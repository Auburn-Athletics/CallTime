"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { seasonTemplates, showTypeSports } from "@/db/schema";
import { audit } from "@/lib/audit";
import { listShowTypes } from "@/lib/data";
import { canManageGames, requireRole } from "@/lib/permissions";
import { MAX_CALL_BEFORE, MAX_LENGTH } from "@/lib/season-import";

// Schedule › Import Schedule › Season Templates (Jake, 2026-11-20): what every game of a season has in common.
// Anyone who adds games of the template's show types can add, change or delete it.

type Result = { error?: string; ok?: string } | null;

const line = (form: FormData, key: string, max: number) =>
  String(form.get(key) ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Adds a template (no id) or saves one. */
export async function saveSeasonTemplate(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  const viewer = await requireRole("scheduler");
  const id = Number(form.get("id")) || null;
  const name = line(form, "name", 80);
  if (!name) return { error: "Give the template a name, like Baseball Home Games." };
  const types = await listShowTypes();
  const type = types.find((t) => t.id === Number(form.get("showTypeId")));
  if (!type) return { error: "Pick a show type." };
  const type2 = Number(form.get("showTypeId2")) ? types.find((t) => t.id === Number(form.get("showTypeId2"))) : null;
  if (type2 === undefined) return { error: "That second show type no longer exists." };
  if (type2?.id === type.id) return { error: "Pick a different second show type, or none." };
  for (const t of [type, type2]) if (t && !canManageGames(viewer, t.id)) return { error: `You don't add ${t.name} games.` };

  const sport = line(form, "sport", 40);
  // A show type with sports (videoboard) needs one of them, so each game gets that sport's positions.
  const db = await getDb();
  const sports = await db
    .select({ showTypeId: showTypeSports.showTypeId, name: showTypeSports.name })
    .from(showTypeSports)
    .where(inArray(showTypeSports.showTypeId, type2 ? [type.id, type2.id] : [type.id]));
  for (const t of [type, type2]) {
    const list = sports.filter((s) => s.showTypeId === t?.id).map((s) => s.name);
    if (t && list.length && !list.some((s) => s.toLowerCase() === sport.toLowerCase()))
      return { error: `${t.name} has sports, so pick one: ${list.join(", ")}.` };
  }

  const callBefore = Math.round(Number(form.get("callBefore")));
  const length = Math.round(Number(form.get("lengthHours")) * 60);
  if (!Number.isFinite(callBefore) || callBefore < 0 || callBefore > MAX_CALL_BEFORE)
    return { error: `Crew call is 0 to ${MAX_CALL_BEFORE} minutes before the start.` };
  if (!Number.isFinite(length) || length < 15 || length > MAX_LENGTH) return { error: `A game is a quarter hour to ${MAX_LENGTH / 60} hours long.` };

  const values = {
    name,
    showTypeId: type.id,
    showTypeId2: type2?.id ?? null,
    sport,
    gamePrefix: line(form, "gamePrefix", 60),
    callBefore,
    length,
    venue: line(form, "venue", 120),
    outlet: line(form, "outlet", 80),
    homeOnly: form.get("homeOnly") === "on",
  };
  const taken = await db
    .select({ id: seasonTemplates.id })
    .from(seasonTemplates)
    .where(
      and(
        sql`lower(${seasonTemplates.name}) = ${name.toLowerCase()}`,
        inArray(
          seasonTemplates.showTypeId,
          types.map((t) => t.id),
        ),
      ),
    );
  if (taken.some((t) => t.id !== id)) return { error: `There's already a template called ${name}. Edit that one instead.` };
  if (id) {
    const [old] = await db.select({ showTypeId: seasonTemplates.showTypeId }).from(seasonTemplates).where(eq(seasonTemplates.id, id));
    if (!old || !types.some((t) => t.id === old.showTypeId)) return { error: "That template no longer exists." };
    if (!canManageGames(viewer, old.showTypeId)) return { error: "You can't change that template." };
    await db
      .update(seasonTemplates)
      .set({ ...values, updatedAt: sql`now()` })
      .where(eq(seasonTemplates.id, id));
  } else await db.insert(seasonTemplates).values(values);
  await audit("season_template", `${id ? "Saved" : "Added"} the season template ${name}.`);
  revalidatePath("/schedule/import");
  return { ok: id ? "Saved." : `Added ${name}.` };
}

export async function deleteSeasonTemplate(form: FormData) {
  const viewer = await requireRole("scheduler");
  const id = Number(form.get("id"));
  const types = await listShowTypes();
  const db = await getDb();
  const [row] = await db.select().from(seasonTemplates).where(eq(seasonTemplates.id, id));
  if (!row || !types.some((t) => t.id === row.showTypeId) || !canManageGames(viewer, row.showTypeId)) return;
  await db.delete(seasonTemplates).where(and(eq(seasonTemplates.id, id), eq(seasonTemplates.showTypeId, row.showTypeId)));
  await audit("season_template", `Deleted the season template ${row.name}.`);
  revalidatePath("/schedule/import");
}
