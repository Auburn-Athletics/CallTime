"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { features } from "@/lib/features";
import { getDb } from "@/db";
import { availabilitySlots } from "@/db/schema";
import { personByScheduleToken } from "@/lib/data";
import { requireRole } from "@/lib/permissions";
import { nowLocal } from "@/lib/time";

import { id } from "./shared";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The person an availability change is for: from their My schedule link, or picked by an admin. */
async function availabilityPerson(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (token) return (await personByScheduleToken(token))?.id;
  await requireRole("scheduler");
  return id.safeParse(form.get("personId")).data;
}

/**
 * Saves a time someone isn't available: a date, start and end times (or all
 * day), weekdays it repeats on, and an optional last date. With slotId, it
 * replaces that slot (the whole repeating series).
 */
export async function saveAvailability(_prev: { error?: string; ok?: string } | null, form: FormData) {
  if (!features().availability) return { error: "Availability is turned off." };
  const personId = await availabilityPerson(form);
  if (!personId) return { error: "Pick the employee." };
  const startDay = String(form.get("startDay") ?? "");
  if (!DAY.test(startDay)) return { error: "Pick a date." };
  const allDay = form.get("allDay") === "on";
  const startTime = allDay ? null : String(form.get("startTime") ?? "");
  const endTime = allDay ? null : String(form.get("endTime") ?? "");
  if (!allDay && (!TIME.test(startTime!) || !TIME.test(endTime!))) return { error: "Pick a start and end time." };
  if (!allDay && endTime! <= startTime!) return { error: "The end time has to be after the start time." };
  const repeat = [...new Set(form.getAll("repeatDays").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  const untilDay = repeat.length && form.get("ends") === "on" ? String(form.get("untilDay") ?? "") : null;
  if (untilDay !== null && !DAY.test(untilDay)) return { error: "Pick the date it ends." };
  if (untilDay && untilDay < startDay) return { error: "The end date can't be before the start date." };
  const notes =
    String(form.get("notes") ?? "")
      .trim()
      .slice(0, 500) || null;
  const values = { personId, startDay, startTime, endTime, repeatDays: repeat.join(","), untilDay, notes };

  const db = await getDb();
  const slotId = id.safeParse(form.get("slotId")).data;
  if (slotId) {
    const [row] = await db
      .update(availabilitySlots)
      .set({ ...values, updatedAt: nowLocal() })
      .where(and(eq(availabilitySlots.id, slotId), eq(availabilitySlots.personId, personId)))
      .returning();
    if (!row) return { error: "That time was already removed." };
  } else {
    await db.insert(availabilitySlots).values({ ...values, createdAt: nowLocal() });
  }
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Removes an unavailable time (every repeat of it). */
export async function deleteAvailability(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const personId = await availabilityPerson(form);
  const slotId = id.safeParse(form.get("slotId")).data;
  if (!personId || !slotId) return { error: "That time was already removed." };
  const db = await getDb();
  await db.delete(availabilitySlots).where(and(eq(availabilitySlots.id, slotId), eq(availabilitySlots.personId, personId)));
  revalidatePath("/", "layout");
  return { ok: "Removed." };
}
