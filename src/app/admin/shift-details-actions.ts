"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { shiftDetailTemplates, showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/permissions";

// Admin settings › Shift Details (Jake, 2026-10-30): a template per show type, and per show type and sport.

type Result = { error?: string; ok?: string } | null;

const text = (form: FormData, key: string, max: number) =>
  String(form.get(key) ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);

/** Adds a template (no id) or saves one. */
export async function saveShiftDetails(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const id = Number(form.get("id")) || null;
  const showTypeId = Number(form.get("showTypeId"));
  const sport = text(form, "sport", 40).replace(/\s+/g, " ");
  const passAsked = String(form.get("pass") ?? "");
  const values = {
    sport,
    startAt: text(form, "startAt", 300),
    pass: passAsked === "yes" || passAsked === "no" ? passAsked : "",
    passNote: text(form, "passNote", 300),
    dressCode: text(form, "dressCode", 300),
  };
  if (!values.startAt && !values.pass && !values.passNote && !values.dressCode) return { error: "Fill in at least one detail." };
  const db = await getDb();
  const [type] = await db.select({ name: showTypes.name }).from(showTypes).where(eq(showTypes.id, showTypeId));
  if (!type) return { error: "That show type no longer exists." };
  const [taken] = await db
    .select({ id: shiftDetailTemplates.id })
    .from(shiftDetailTemplates)
    .where(
      and(
        eq(shiftDetailTemplates.showTypeId, showTypeId),
        sql`lower(${shiftDetailTemplates.sport}) = ${sport.toLowerCase()}`,
        id ? ne(shiftDetailTemplates.id, id) : undefined,
      ),
    );
  const which = sport ? `${type.name} ${sport}` : `every ${type.name} game`;
  if (taken) return { error: `There's already a template for ${which}. Edit that one instead.` };
  if (id) {
    const [row] = await db
      .update(shiftDetailTemplates)
      .set({ ...values, updatedAt: sql`now()` })
      .where(and(eq(shiftDetailTemplates.id, id), eq(shiftDetailTemplates.showTypeId, showTypeId)))
      .returning();
    if (!row) return { error: "That template no longer exists." };
  } else await db.insert(shiftDetailTemplates).values({ showTypeId, ...values });
  await audit("shift_details", `${id ? "Saved" : "Added"} the Shift Details for ${which}.`);
  revalidatePath("/", "layout");
  return { ok: id ? "Saved." : `Added Shift Details for ${which}.` };
}

export async function deleteShiftDetails(form: FormData) {
  await requireRole("admin");
  const db = await getDb();
  const [gone] = await db
    .delete(shiftDetailTemplates)
    .where(eq(shiftDetailTemplates.id, Number(form.get("id"))))
    .returning();
  if (gone) await audit("shift_details", `Deleted the Shift Details for ${gone.sport ? `a show type's ${gone.sport} games` : "a show type"}.`);
  revalidatePath("/", "layout");
}
