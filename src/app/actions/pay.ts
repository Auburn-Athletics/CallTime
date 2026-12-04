"use server";

import { requireHere } from "@/lib/department";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { people, personPositions, positions } from "@/db/schema";
import { audit } from "@/lib/audit";
import { isAdmin, requireRole, requirePower } from "@/lib/permissions";
import { APPLY_TO_STAFF, heldPositions, OWN_RATE, rateChanges } from "@/lib/payroll-rules";

import { id, formRates, applyHourlyOnly, formHourlyOnly } from "./shared";

/**
 * Sets a position's digital, VB, linear and football pay rates (the time card). Staff approved for the
 * position later get this rate; with "applyToStaff" everyone who already has
 * the position gets it too.
 */
export async function setPositionRate(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const me = await requirePower("payroll");
  const positionId = id.parse(form.get("positionId"));
  await requireHere(positions, positionId);
  const applyToStaff = form.get("applyToStaff") === "on";
  // Someone with Payroll and Reports but not an administrator doesn't set their own pay, nor overwrite everyone's
  // (security review, 2026-11-18).
  if (!isAdmin(me)) {
    if (applyToStaff) return { error: APPLY_TO_STAFF };
    if ((await heldPositions(me.id, [positionId])).length) return { error: OWN_RATE };
  }
  const db = await getDb();
  const [position] = await db.select().from(positions).where(eq(positions.id, positionId));
  if (!position) return { error: "That position was deleted." };
  const rates = position.hourlyOnly ? formHourlyOnly(form) : formRates(form);
  if (!rates) return { error: "Enter a dollar amount, like 12.50." };
  const updated = await db.transaction(async (tx) => {
    await tx.update(positions).set(rates).where(eq(positions.id, positionId));
    if (!applyToStaff) return 0;
    return position.hourlyOnly
      ? await applyHourlyOnly(tx, positionId, rates)
      : (await tx.update(personPositions).set(rates).where(eq(personPositions.positionId, positionId)).returning()).length;
  });
  // Which rates changed, never the dollar amounts (Campus IT advice, Dec 4 2026: keep pay out of the activity log).
  const changed = rateChanges(position, rates, position.hourlyOnly);
  await audit(
    "rates.changed",
    `Changed ${position.name}'s pay rates${changed ? `: ${changed} (amounts aren't kept in the log)` : " (no amounts changed)"}${updated ? `, and gave them to ${updated} ${updated === 1 ? "person" : "people"} with the position` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ok: updated ? `Saved, and updated ${updated} ${updated === 1 ? "person" : "people"}.` : "Saved." };
}

/** An administrator setting a PSC's own hourly rate on their profile (Jake, 2026-10-15); blank clears it. */
export async function setPscRate(_prev: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const raw = String(form.get("rate") ?? "").trim();
  const dollars = raw === "" ? null : Number(raw);
  if (dollars != null && !(Number.isFinite(dollars) && dollars >= 0 && dollars <= 1000)) return { error: "Enter a rate between $0 and $1,000." };
  const db = await getDb();
  await db
    .update(people)
    .set({ pscRateCents: dollars == null ? null : Math.round(dollars * 100) })
    .where(eq(people.id, personId));
  revalidatePath("/", "layout");
  return { ok: dollars == null ? "Cleared. Their position rates apply." : "Saved." };
}

/** An administrator setting someone's weekly hour limit (0–29) on their profile; empty uses the department default. */
export async function setHourLimit(_prev: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const raw = String(form.get("limit") ?? "");
  const limit = raw === "" ? null : z.coerce.number().int().min(0).max(29).safeParse(raw).data;
  if (limit === undefined) return { error: "Pick 0 to 29 hours." };
  const db = await getDb();
  await db.update(people).set({ weeklyHourLimit: limit }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
