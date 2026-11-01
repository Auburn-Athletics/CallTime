"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { positions, showTypeSportPositions, showTypeSports, showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { inDepartment } from "@/lib/department";
import { requireRole } from "@/lib/permissions";

// Sports on a show type (Jake, 2026-10-29): videoboard positions vary by sport, so each sport keeps
// its own positions and counts, and New Game starts with the picked sport's list.

type Result = { error?: string; ok?: string } | null;

/** Adds a sport (no sportId) or saves one: its name and the positions it needs, with how many. */
export async function saveSport(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const showTypeId = Number(form.get("showTypeId"));
  const sportId = Number(form.get("sportId")) || null;
  const name = String(form.get("name") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!name) return { error: "Give the sport a name." };
  if (name.length > 40) return { error: "Keep the name to 40 characters or fewer." };
  const db = await getDb();
  const [type] = await db
    .select({ name: showTypes.name })
    .from(showTypes)
    .where(and(eq(showTypes.id, showTypeId), await inDepartment(showTypes.departmentId)));
  if (!type) return { error: "That show type no longer exists." };
  const [taken] = await db
    .select({ id: showTypeSports.id })
    .from(showTypeSports)
    .where(
      and(
        eq(showTypeSports.showTypeId, showTypeId),
        sql`lower(${showTypeSports.name}) = ${name.toLowerCase()}`,
        sportId ? ne(showTypeSports.id, sportId) : undefined,
      ),
    );
  if (taken) return { error: `${type.name} already has ${name}.` };
  const known = new Set(
    (
      await db
        .select({ id: positions.id })
        .from(positions)
        .where(await inDepartment(positions.departmentId))
    ).map((p) => p.id),
  );
  const picked = [...known]
    .filter((pid) => form.get(`pos-${pid}`) === "on")
    .map((pid) => ({ positionId: pid, count: Math.min(30, Math.max(1, Math.round(Number(form.get(`count-${pid}`)) || 1))) }));
  if (!picked.length) return { error: "Check at least one position." };
  await db.transaction(async (tx) => {
    let idNow = sportId;
    if (idNow) {
      const [row] = await tx
        .update(showTypeSports)
        .set({ name })
        .where(and(eq(showTypeSports.id, idNow), eq(showTypeSports.showTypeId, showTypeId)))
        .returning();
      if (!row) throw new Error("That sport no longer exists.");
      await tx.delete(showTypeSportPositions).where(eq(showTypeSportPositions.sportId, idNow));
    } else {
      [{ id: idNow }] = await tx.insert(showTypeSports).values({ showTypeId, name }).returning({ id: showTypeSports.id });
    }
    await tx.insert(showTypeSportPositions).values(picked.map((p) => ({ ...p, sportId: idNow! })));
  });
  await audit(
    "show_type.sport",
    `${sportId ? "Saved" : "Added"} ${name} on ${type.name} with ${picked.length} ${picked.length === 1 ? "position" : "positions"}.`,
  );
  revalidatePath("/", "layout");
  return { ok: sportId ? `Saved ${name}.` : `Added ${name}.` };
}

export async function deleteSport(form: FormData) {
  await requireRole("admin");
  const sportId = Number(form.get("sportId"));
  const db = await getDb();
  const [gone] = await db.delete(showTypeSports).where(eq(showTypeSports.id, sportId)).returning();
  if (gone) await audit("show_type.sport", `Deleted the sport ${gone.name} from a show type. Games already scheduled keep their positions.`);
  revalidatePath("/", "layout");
}
