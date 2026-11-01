"use server";

import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { eventShiftDetails, events, shiftDetailTemplates, showTypes } from "@/db/schema";
import { audit } from "@/lib/audit";
import { inDepartment } from "@/lib/department";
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
  const [type] = await db
    .select({ name: showTypes.name })
    .from(showTypes)
    .where(and(eq(showTypes.id, showTypeId), await inDepartment(showTypes.departmentId)));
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
    .where(
      and(
        eq(shiftDetailTemplates.id, Number(form.get("id"))),
        inArray(
          shiftDetailTemplates.showTypeId,
          db
            .select({ id: showTypes.id })
            .from(showTypes)
            .where(await inDepartment(showTypes.departmentId)),
        ),
      ),
    )
    .returning();
  if (gone) await audit("shift_details", `Deleted the Shift Details for ${gone.sport ? `a show type's ${gone.sport} games` : "a show type"}.`);
  revalidatePath("/", "layout");
}

/**
 * Copies every template of one show type to another (Jake, 2026-10-30: digital and linear broadcasts share
 * their Shift Details). A template the other show type already has for the same sport is replaced; its
 * templates for other sports stay.
 */
export async function copyShiftDetails(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const fromId = Number(form.get("fromId"));
  const toId = Number(form.get("toId"));
  if (!toId) return { error: "Pick a show type to copy to." };
  if (toId === fromId) return { error: "Pick a different show type." };
  const db = await getDb();
  const types = await db
    .select({ id: showTypes.id, name: showTypes.name })
    .from(showTypes)
    .where(await inDepartment(showTypes.departmentId));
  const from = types.find((t) => t.id === fromId);
  const to = types.find((t) => t.id === toId);
  if (!from || !to) return { error: "That show type no longer exists." };
  const rows = await db.select().from(shiftDetailTemplates).where(eq(shiftDetailTemplates.showTypeId, fromId));
  if (!rows.length) return { error: `${from.name} has no Shift Details to copy.` };
  await db.transaction(async (tx) => {
    for (const r of rows) {
      await tx
        .delete(shiftDetailTemplates)
        .where(and(eq(shiftDetailTemplates.showTypeId, toId), sql`lower(${shiftDetailTemplates.sport}) = ${r.sport.toLowerCase()}`));
      await tx.insert(shiftDetailTemplates).values({
        showTypeId: toId,
        sport: r.sport,
        startAt: r.startAt,
        pass: r.pass,
        passNote: r.passNote,
        dressCode: r.dressCode,
      });
    }
  });
  const n = `${rows.length} ${rows.length === 1 ? "template" : "templates"}`;
  await audit("shift_details", `Copied ${n} of Shift Details from ${from.name} to ${to.name}.`);
  revalidatePath("/", "layout");
  return { ok: `Copied ${n} to ${to.name}.` };
}

/**
 * Shift Details for one game (Jake, 2026-11-01), from the game page: a filled-in field wins over the
 * templates for that game only. Clearing every field (or Use the Templates) goes back to the templates.
 */
export async function saveGameShiftDetails(_prev: Result, form: FormData): Promise<NonNullable<Result>> {
  await requireRole("admin");
  const eventId = Number(form.get("eventId"));
  const db = await getDb();
  const [event] = await db
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(and(eq(events.id, eventId), await inDepartment(events.departmentId)));
  if (!event) return { error: "That game no longer exists." };
  const passAsked = String(form.get("pass") ?? "");
  const values = {
    startAt: text(form, "startAt", 300),
    pass: passAsked === "yes" || passAsked === "no" ? passAsked : "",
    passNote: text(form, "passNote", 300),
    dressCode: text(form, "dressCode", 300),
  };
  const clear = form.get("clear") === "1" || (!values.startAt && !values.pass && !values.passNote && !values.dressCode);
  if (clear) {
    await db.delete(eventShiftDetails).where(eq(eventShiftDetails.eventId, eventId));
    await audit("shift_details", `Shift Details for ${event.title} went back to the templates.`, { eventId });
  } else {
    await db
      .insert(eventShiftDetails)
      .values({ eventId, ...values })
      .onConflictDoUpdate({ target: eventShiftDetails.eventId, set: values });
    await audit("shift_details", `Saved Shift Details for ${event.title} only.`, { eventId });
  }
  revalidatePath("/", "layout");
  return { ok: clear ? "Back to the templates." : "Saved for this game." };
}
