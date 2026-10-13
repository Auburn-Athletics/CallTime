"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import {
  crewTemplatePositions,
  crewTemplates,
  events,
  people,
  personPhotos,
  personPositions,
  personShowTypes,
  personType,
  positions,
  shifts,
  shiftStatus,
  showTypes,
  unavailability,
} from "@/db/schema";
import { parsePrefs, PREFS_COOKIE, type WidgetId } from "@/lib/dashboard-prefs";
import { SHOW_TYPE_COLORS } from "@/lib/show-colors";
import { fromInputValue } from "@/lib/time";

const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const id = z.coerce.number().int().positive();

const eventInput = z
  .object({
    title: z.string().trim().min(1, "Give the event a title"),
    showTypeId: z
      .string()
      .optional()
      .transform((v) => (v ? Number(v) : null)),
    sport: optional,
    venue: optional,
    outlet: optional,
    callTime: z.string().min(1).transform(fromInputValue),
    startsAt: z.string().min(1).transform(fromInputValue),
    endsAt: z.string().min(1).transform(fromInputValue),
    notes: optional,
  })
  .refine((e) => e.callTime <= e.startsAt && e.startsAt < e.endsAt, {
    message: "Call time must be before the start, and the start before the end",
  });

function fields(form: FormData) {
  return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
}

export async function createEvent(form: FormData) {
  const data = eventInput.parse(fields(form));
  const templateId = form.get("templateId") ? id.parse(form.get("templateId")) : null;
  const db = await getDb();
  const [event] = await db.insert(events).values(data).returning();

  if (templateId) {
    const rows = await db
      .select()
      .from(crewTemplatePositions)
      .where(eq(crewTemplatePositions.templateId, templateId));
    const newShifts = rows.flatMap((r) =>
      Array.from({ length: r.count }, () => ({
        eventId: event.id,
        positionId: r.positionId,
        startsAt: event.callTime,
        endsAt: event.endsAt,
      })),
    );
    if (newShifts.length) await db.insert(shifts).values(newShifts);
  }
  revalidatePath("/", "layout");
  redirect(`/events/${event.id}`);
}

export async function updateEvent(form: FormData) {
  const eventId = id.parse(form.get("id"));
  const data = eventInput.parse(fields(form));
  const db = await getDb();
  const [before] = await db.select().from(events).where(eq(events.id, eventId));
  await db.update(events).set(data).where(eq(events.id, eventId));
  // Shifts that still had the event's old times follow the new ones.
  if (before) {
    await db
      .update(shifts)
      .set({ startsAt: data.callTime })
      .where(and(eq(shifts.eventId, eventId), eq(shifts.startsAt, before.callTime)));
    await db
      .update(shifts)
      .set({ endsAt: data.endsAt })
      .where(and(eq(shifts.eventId, eventId), eq(shifts.endsAt, before.endsAt)));
  }
  revalidatePath("/", "layout");
  redirect(`/events/${eventId}`);
}

export async function deleteEvent(form: FormData) {
  const eventId = id.parse(form.get("id"));
  const db = await getDb();
  await db.delete(events).where(eq(events.id, eventId));
  revalidatePath("/", "layout");
  redirect("/schedule");
}

export async function addShift(form: FormData) {
  const eventId = id.parse(form.get("eventId"));
  const positionId = id.parse(form.get("positionId"));
  const db = await getDb();
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return;
  await db.insert(shifts).values({ eventId, positionId, startsAt: event.callTime, endsAt: event.endsAt });
  revalidatePath(`/events/${eventId}`);
}

export async function removeShift(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  const db = await getDb();
  const [shift] = await db.delete(shifts).where(eq(shifts.id, shiftId)).returning();
  revalidatePath(`/events/${shift?.eventId ?? ""}`);
}

/** Puts a person on a shift (as offered) or clears it back to open. */
export async function assignShift(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  const raw = form.get("personId");
  const personId = raw ? id.parse(raw) : null;
  const db = await getDb();
  const [shift] = await db
    .update(shifts)
    .set({ personId, status: personId ? "offered" : "open" })
    .where(eq(shifts.id, shiftId))
    .returning();
  revalidatePath("/", "layout");
  revalidatePath(`/events/${shift?.eventId ?? ""}`);
}

export async function setShiftStatus(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  const status = z.enum(shiftStatus.enumValues).parse(form.get("status"));
  const db = await getDb();
  await db.update(shifts).set({ status }).where(eq(shifts.id, shiftId));
  revalidatePath("/", "layout");
}

export async function updateShiftTimes(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  const startsAt = fromInputValue(z.string().min(1).parse(form.get("startsAt")));
  const endsAt = fromInputValue(z.string().min(1).parse(form.get("endsAt")));
  if (endsAt <= startsAt) return;
  const db = await getDb();
  await db.update(shifts).set({ startsAt, endsAt }).where(eq(shifts.id, shiftId));
  revalidatePath("/", "layout");
}

const personInput = z
  .object({
    firstName: z.string().trim().min(1, "First name is required"),
    lastName: z.string().trim().min(1, "Last name is required"),
    email: z.string().trim().email("Enter a valid email"),
    phone: optional,
    bannerId: optional,
    employeeId: optional,
    birthday: optional,
    type: z.enum(personType.enumValues),
    notes: optional,
  })
  .refine((p) => p.type !== "student" || (p.bannerId && /^\d{9}$/.test(p.bannerId)), {
    message: "Students need a 9-digit Banner ID",
    path: ["bannerId"],
  })
  // Banner IDs only apply to students.
  .transform((p) => (p.type === "student" ? p : { ...p, bannerId: null }));

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

async function savePhoto(personId: number, form: FormData) {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return;
  if (!PHOTO_TYPES.includes(file.type)) throw new Error("Profile pictures must be JPEG, PNG, WebP, or GIF");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("Profile pictures must be under 4 MB");
  const data = new Uint8Array(await file.arrayBuffer());
  const db = await getDb();
  const updatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  await db
    .insert(personPhotos)
    .values({ personId, contentType: file.type, data, updatedAt })
    .onConflictDoUpdate({ target: personPhotos.personId, set: { contentType: file.type, data, updatedAt } });
}

/** Saves the positions a person can work and the show types they're approved for. */
async function saveQualifications(personId: number, form: FormData) {
  const positionIds = form.getAll("positionIds").map((v) => id.parse(v));
  const showTypeIds = form.getAll("showTypeIds").map((v) => id.parse(v));
  const db = await getDb();
  await db.delete(personPositions).where(eq(personPositions.personId, personId));
  if (positionIds.length) {
    await db.insert(personPositions).values(positionIds.map((positionId) => ({ personId, positionId })));
  }
  await db.delete(personShowTypes).where(eq(personShowTypes.personId, personId));
  if (showTypeIds.length) {
    await db.insert(personShowTypes).values(showTypeIds.map((showTypeId) => ({ personId, showTypeId })));
  }
}

export async function createPerson(form: FormData) {
  const data = personInput.parse(fields(form));
  const db = await getDb();
  const [person] = await db.insert(people).values(data).returning();
  await saveQualifications(person.id, form);
  await savePhoto(person.id, form);
  revalidatePath("/staff");
  redirect(`/staff/${person.id}`);
}

export async function updatePerson(form: FormData) {
  const personId = id.parse(form.get("id"));
  const data = personInput.parse(fields(form));
  const db = await getDb();
  await db.update(people).set(data).where(eq(people.id, personId));
  await saveQualifications(personId, form);
  await savePhoto(personId, form);
  revalidatePath("/", "layout");
}

/**
 * A new hire creating their own profile from the sign-up link. The profile
 * waits for a scheduler to approve it and set positions and show types.
 */
export async function submitProfile(form: FormData) {
  const data = personInput.parse(fields(form));
  const db = await getDb();
  const [person] = await db
    .insert(people)
    .values({ ...data, notes: null, approved: false })
    .returning();
  await savePhoto(person.id, form);
  revalidatePath("/staff");
  redirect("/join/thanks");
}

export async function approvePerson(form: FormData) {
  const personId = id.parse(form.get("id"));
  const db = await getDb();
  await db.update(people).set({ approved: true }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
  redirect(`/staff/${personId}`);
}

export async function rejectPerson(form: FormData) {
  const personId = id.parse(form.get("id"));
  const db = await getDb();
  await db.delete(people).where(and(eq(people.id, personId), eq(people.approved, false)));
  revalidatePath("/staff");
  redirect("/staff");
}

export async function setPersonActive(form: FormData) {
  const personId = id.parse(form.get("id"));
  const active = form.get("active") === "true";
  const db = await getDb();
  await db.update(people).set({ active }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
}

export async function addUnavailable(form: FormData) {
  const personId = id.parse(form.get("personId"));
  const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(form.get("day"));
  const reason = optional.parse(form.get("reason") ?? "");
  const db = await getDb();
  await db.insert(unavailability).values({ personId, day, reason }).onConflictDoNothing();
  revalidatePath(`/staff/${personId}`);
}

export async function removeUnavailable(form: FormData) {
  const rowId = id.parse(form.get("id"));
  const db = await getDb();
  const [row] = await db.delete(unavailability).where(eq(unavailability.id, rowId)).returning();
  revalidatePath(`/staff/${row?.personId ?? ""}`);
}

export async function createPosition(form: FormData) {
  const name = z.string().trim().min(1).parse(form.get("name"));
  const db = await getDb();
  await db.insert(positions).values({ name, sortOrder: 100 }).onConflictDoNothing();
  revalidatePath("/setup");
}

export async function createTemplate(form: FormData) {
  const name = z.string().trim().min(1).parse(form.get("name"));
  const db = await getDb();
  const [template] = await db.insert(crewTemplates).values({ name }).returning();
  const rows = [...form.entries()]
    .filter(([k]) => k.startsWith("count-"))
    .map(([k, v]) => ({ positionId: id.parse(k.slice(6)), count: z.coerce.number().int().min(0).parse(v || 0) }))
    .filter((r) => r.count > 0)
    .map((r) => ({ ...r, templateId: template.id }));
  if (rows.length) await db.insert(crewTemplatePositions).values(rows);
  revalidatePath("/setup");
}

export async function deleteTemplate(form: FormData) {
  const templateId = id.parse(form.get("id"));
  const db = await getDb();
  await db.delete(crewTemplates).where(eq(crewTemplates.id, templateId));
  revalidatePath("/setup");
}

export async function createShowType(form: FormData) {
  const name = z.string().trim().min(1).parse(form.get("name"));
  const color = z.enum(SHOW_TYPE_COLORS).catch("slate").parse(form.get("color"));
  const db = await getDb();
  const existing = await db.select().from(showTypes);
  await db
    .insert(showTypes)
    .values({ name, color, sortOrder: existing.length })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/** Deleting a show type keeps its events; they just lose the label. */
export async function deleteShowType(form: FormData) {
  const showTypeId = id.parse(form.get("id"));
  const db = await getDb();
  await db.delete(showTypes).where(eq(showTypes.id, showTypeId));
  revalidatePath("/", "layout");
}

/** Shows, hides, or moves one dashboard panel for this browser. */
export async function updateDashboard(form: FormData) {
  const [op, widget] = String(form.get("op") ?? "").split(":") as [string, WidgetId];
  const store = await cookies();
  const prefs = parsePrefs(store.get(PREFS_COOKIE)?.value);
  const i = prefs.order.indexOf(widget);
  if (i === -1) return;

  if (op === "toggle") {
    prefs.hidden = prefs.hidden.includes(widget) ? prefs.hidden.filter((w) => w !== widget) : [...prefs.hidden, widget];
  } else if (op === "up" && i > 0) {
    [prefs.order[i - 1], prefs.order[i]] = [prefs.order[i], prefs.order[i - 1]];
  } else if (op === "down" && i < prefs.order.length - 1) {
    [prefs.order[i + 1], prefs.order[i]] = [prefs.order[i], prefs.order[i + 1]];
  }
  store.set(PREFS_COOKIE, JSON.stringify(prefs), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/");
}
