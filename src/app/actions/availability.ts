"use server";

import { and, asc, eq, gt, gte, inArray, lt, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { features } from "@/lib/features";
import { getDb } from "@/db";
import { availabilitySlots, events, people, positions, shifts } from "@/db/schema";
import { blocks } from "@/lib/availability";
import { notifyAdmins } from "@/lib/notify";
import { notifySchedulers } from "@/lib/scheduler-alerts";
import { formatTime } from "@/lib/time";
import { actingPerson, signInFirst } from "@/lib/schedule-link";
import { requireRole } from "@/lib/permissions";
import { addDays, formatShortDay, nowLocal, today } from "@/lib/time";
import { parseClassCalendar } from "@/lib/class-import";

import { id } from "./shared";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The person an availability change is for: themselves from their My schedule page (signed in), or picked by an admin. */
async function availabilityPerson(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (token) return (await actingPerson(token))?.id;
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
  if (!personId) return { error: form.get("token") ? signInFirst("change your availability") : "Pick the employee." };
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
  // A one-time time off on a day that's already gone can't affect any schedule (walkthrough, Dec 14); repeating times may start in the past.
  if (!id.safeParse(form.get("slotId")).data && !repeat.length && startDay < today()) return { error: "That day has already passed." };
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
  // Marked unavailable over a shift they're already on (Nov 27 list, Jake): warn them now and tell the scheduler,
  // instead of leaving it for Check Schedule to find later.
  const clashes = await shiftsDuring(personId, values);
  if (!clashes.length) return { ok: "Saved." };
  const list = clashes.map((c) => `${formatShortDay(c.startsAt)} ${formatTime(c.startsAt)}: ${c.title}, ${c.positionName}`);
  const [who] = await db.select({ firstName: people.firstName, lastName: people.lastName }).from(people).where(eq(people.id, personId));
  const name = who ? `${who.firstName} ${who.lastName}` : "Someone";
  const message = {
    subject: `${name} marked unavailable during ${clashes.length === 1 ? "a shift" : `${clashes.length} shifts`}`,
    text: `${list.join("\n")}\n\nThey're still on ${clashes.length === 1 ? "it" : "them"}. Find someone else or talk with them.`,
  };
  const acting = await actingPerson(String(form.get("token") ?? "") || undefined).catch(() => null);
  const notified = new Set<number>();
  for (const c of clashes)
    if (!notified.has(c.eventId)) {
      notified.add(c.eventId);
      await notifySchedulers("changed", { eventId: c.eventId, positionId: c.positionId }, message, acting?.id);
    }
  await notifyAdmins("changed", { ...message, path: `/events/${clashes[0].eventId}` }, acting?.id);
  return {
    ok: `Saved. Heads up: you're still on ${clashes.length === 1 ? "a shift" : `${clashes.length} shifts`} during this time (${list
      .slice(0, 3)
      .join(
        "; ",
      )}${clashes.length > 3 ? "; …" : ""}). Your supervisor was told. Release or swap ${clashes.length === 1 ? "it" : "them"} if you can't work.`,
  };
}

/** The person's upcoming shifts (the next four months at most) that an unavailable time covers. */
async function shiftsDuring(
  personId: number,
  slot: { startDay: string; startTime: string | null; endTime: string | null; repeatDays: string; untilDay: string | null },
) {
  const now = nowLocal();
  const last = slot.repeatDays ? (slot.untilDay ?? addDays(today(), 120)) : slot.startDay;
  const db = await getDb();
  const rows = await db
    .select({
      id: shifts.id,
      eventId: shifts.eventId,
      positionId: shifts.positionId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      positionName: positions.name,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(
      and(
        eq(shifts.personId, personId),
        inArray(shifts.status, ["offered", "confirmed"]),
        gt(shifts.startsAt, now),
        lt(shifts.startsAt, `${addDays(last, 1)} 00:00:00`),
        gte(shifts.endsAt, `${slot.startDay} 00:00:00`),
      ),
    )
    .orderBy(asc(shifts.startsAt));
  return rows.filter((r) => blocks(slot, r.startsAt, r.endsAt));
}

/** Removes an unavailable time (every repeat of it). */
export async function deleteAvailability(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const personId = await availabilityPerson(form);
  const slotId = id.safeParse(form.get("slotId")).data;
  if (!personId) return { error: form.get("token") ? signInFirst("change your availability") : "Pick the employee." };
  if (!slotId) return { error: "That time was already removed." };
  const db = await getDb();
  await db.delete(availabilitySlots).where(and(eq(availabilitySlots.id, slotId), eq(availabilitySlots.personId, personId)));
  revalidatePath("/", "layout");
  return { ok: "Removed." };
}

/**
 * Import Classes (Jake, 2026-11-17): a calendar file (.ics) from Outlook, Google Calendar or Canvas. Each class that
 * repeats every week becomes a repeating "not available" time until the class (or the semester) ends. A class
 * already there with the same days and times isn't added twice.
 */
export async function importClasses(_prev: { error?: string; ok?: string } | null, form: FormData) {
  if (!features().availability) return { error: "Availability is turned off." };
  const personId = await availabilityPerson(form);
  if (!personId) return { error: form.get("token") ? signInFirst("change your availability") : "Pick the employee." };
  const file = form.get("calendar");
  if (!(file instanceof File) || file.size === 0) return { error: "Pick your calendar file (it ends in .ics)." };
  if (file.size > 2_000_000) return { error: "That file is too big. Export just your class calendar." };
  const textOf = await file.text();
  if (!textOf.includes("BEGIN:VCALENDAR")) return { error: "That isn't a calendar file. Export your classes as an .ics file and try again." };
  const { classes, skipped } = parseClassCalendar(textOf, today());
  // A class schedule is a few dozen rows at most (security review, 2026-11-18: import caps).
  if (classes.length > 100) return { error: "That calendar has more than 100 weekly events. Export just your class calendar." };
  if (!classes.length)
    return {
      error: skipped
        ? "No classes this semester were found in that file. Only classes that repeat every week come in."
        : "No weekly classes were found in that file.",
    };
  const db = await getDb();
  const existing = await db.select().from(availabilitySlots).where(eq(availabilitySlots.personId, personId));
  const key = (v: { startTime: string | null; endTime: string | null; repeatDays: string; untilDay: string | null }) =>
    `${v.startTime?.slice(0, 5)}|${v.endTime?.slice(0, 5)}|${v.repeatDays}|${v.untilDay}`;
  const have = new Set(existing.map(key));
  const now = nowLocal();
  const rows = classes
    .map((c) => ({
      personId,
      startDay: c.startDay,
      startTime: c.startTime,
      endTime: c.endTime,
      repeatDays: c.repeatDays.join(","),
      untilDay: c.untilDay,
      // Just "Class": course titles aren't kept (security review, 2026-11-18; see the privacy page).
      notes: "Class",
      createdAt: now,
    }))
    .filter((r) => !have.has(key(r)));
  if (rows.length) await db.insert(availabilitySlots).values(rows);
  revalidatePath("/", "layout");
  const already = classes.length - rows.length;
  const parts = [
    rows.length ? `Added ${rows.length} ${rows.length === 1 ? "class" : "classes"}.` : "Those classes were already on your availability.",
    already && rows.length ? `${already} ${already === 1 ? "was" : "were"} already there.` : "",
    skipped
      ? `${skipped} ${skipped === 1 ? "event" : "events"} didn't repeat weekly or had ended, so ${skipped === 1 ? "it was" : "they were"} left out.`
      : "",
  ];
  return { ok: parts.filter(Boolean).join(" ") };
}

/**
 * Copy This Week (Jake, 2026-11-26): every one-off time in the week starting `weekStart` is added on the same
 * weekday of each later week, up to `through` (the end of that month). Repeating times already cover later
 * weeks, and notes the app added for released shifts aren't copied. A time already there isn't added twice.
 */
export async function copyAvailabilityWeek(_prev: { error?: string; ok?: string } | null, form: FormData) {
  if (!features().availability) return { error: "Availability is turned off." };
  const personId = await availabilityPerson(form);
  if (!personId) return { error: form.get("token") ? signInFirst("change your availability") : "Pick the employee." };
  const weekStart = String(form.get("weekStart") ?? "");
  const through = String(form.get("through") ?? "");
  if (!DAY.test(weekStart) || !DAY.test(through) || through <= addDays(weekStart, 6)) return { error: "Pick a week to copy." };
  if (through > addDays(weekStart, 42)) return { error: "Copy up to the end of the month." };
  const db = await getDb();
  const week = await db
    .select()
    .from(availabilitySlots)
    .where(
      and(
        eq(availabilitySlots.personId, personId),
        eq(availabilitySlots.repeatDays, ""),
        gte(availabilitySlots.startDay, weekStart),
        lte(availabilitySlots.startDay, addDays(weekStart, 6)),
      ),
    );
  const source = week.filter((s) => !s.notes?.startsWith("Released shift:"));
  if (!source.length) return { error: "This week has no times to copy. Add one first." };
  const later = await db
    .select()
    .from(availabilitySlots)
    .where(
      and(eq(availabilitySlots.personId, personId), gte(availabilitySlots.startDay, addDays(weekStart, 7)), lte(availabilitySlots.startDay, through)),
    );
  const have = new Set(later.map((s) => `${s.startDay}|${s.startTime}|${s.endTime}`));
  const rows: (typeof availabilitySlots.$inferInsert)[] = [];
  for (let k = 1; ; k++) {
    const days = source.map((s) => ({ s, day: addDays(s.startDay, 7 * k) }));
    if (days.every((d) => d.day > through)) break;
    for (const { s, day } of days) {
      const key = `${day}|${s.startTime}|${s.endTime}`;
      if (day > through || have.has(key)) continue;
      have.add(key);
      rows.push({
        personId,
        startDay: day,
        startTime: s.startTime,
        endTime: s.endTime,
        repeatDays: "",
        untilDay: null,
        notes: s.notes,
        createdAt: nowLocal(),
      });
    }
  }
  if (rows.length) await db.insert(availabilitySlots).values(rows);
  revalidatePath("/", "layout");
  return {
    ok: rows.length
      ? `Copied ${rows.length} time${rows.length === 1 ? "" : "s"} through ${formatShortDay(`${through} 00:00:00`)}.`
      : "Those weeks already match.",
  };
}
