"use server";

import { requireHere, requirePeopleHere } from "@/lib/department";
import { and, eq, gt, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { events, positions, shifts, showTypes, timePunches } from "@/db/schema";
import { openPunch } from "@/lib/data";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { requirePower } from "@/lib/permissions";
import { formatDay, formatTime, fromInputValue, nowLocal } from "@/lib/time";

import { id, needPunches, personName, togglePunch, insertPunch } from "./shared";

/** A scheduler clocking someone in or out by hand from the Time Clock tab. */
export async function clockForPerson(form: FormData) {
  // Clocking someone else in or out is for administrators only.
  await requirePower("timeClock");
  await togglePunch(id.parse(form.get("personId")), "scheduler");
}

/** A scheduler correcting a punch's times. */
export async function updatePunch(form: FormData) {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  await needPunches();
  const clockIn = fromInputValue(z.string().min(1).parse(form.get("clockIn")));
  const out = z.string().parse(form.get("clockOut") ?? "");
  const clockOut = out ? fromInputValue(out) : null;
  if (clockOut && clockOut <= clockIn) return;
  const notes =
    z
      .string()
      .trim()
      .max(2000)
      .parse(form.get("notes") ?? "") || null;
  const db = await getDb();
  const [before] = await db.select().from(timePunches).where(eq(timePunches.id, punchId));
  if (!before) return;
  // Changed times need a fresh approval; a notes-only edit keeps it.
  const timesChanged = before.clockIn !== clockIn || before.clockOut !== clockOut;
  try {
    await db
      .update(timePunches)
      .set({ clockIn, clockOut, notes, ...(timesChanged ? { approvedAt: null } : {}) })
      .where(eq(timePunches.id, punchId));
  } catch (error) {
    // Emptying the clock-out while they have another clock-in open would put them on the clock twice.
    if (isUniqueViolation(error)) return;
    throw error;
  }
  if (timesChanged)
    await audit(
      "punch.edited",
      `Changed ${await personName(before.personId)}'s clock time from ${punchText(before.clockIn, before.clockOut)} to ${punchText(clockIn, clockOut)}.`,
      { personId: before.personId },
    );
  revalidatePath("/time-clock", "layout");
}

export async function deletePunch(form: FormData) {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  await needPunches();
  const db = await getDb();
  const [gone] = await db.delete(timePunches).where(eq(timePunches.id, punchId)).returning();
  if (gone)
    await audit("punch.deleted", `Deleted ${await personName(gone.personId)}'s clock time, ${punchText(gone.clockIn, gone.clockOut)}.`, {
      personId: gone.personId,
    });
  revalidatePath("/time-clock", "layout");
}

const punchText = (clockIn: string, clockOut: string | null) =>
  `${formatDay(clockIn)} ${formatTime(clockIn)} – ${clockOut ? formatTime(clockOut) : "still on the clock"}`;

/**
 * An admin adding time by hand for someone who forgot to clock in: the
 * clock-in, and the clock-out unless "Only clock in" is checked. The show type
 * and position must be ones the person is approved and qualified for.
 */
export async function addClockTime(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const parsed = z
    .object({
      personId: id,
      showTypeId: id,
      positionId: id,
      clockIn: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
      clockOut: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
        .optional(),
      onlyClockIn: z.literal("on").optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => v !== "")));
  if (!parsed.success) return { error: "Pick the employee, show type, position, and times." };
  const { personId, showTypeId, positionId, notes, onlyClockIn } = parsed.data;
  await requirePower("timeClock");
  await requirePeopleHere(personId);
  // Any show type and position can be picked (Jake, 2026-11-03: Linear and Football Videoboard crews clock in to
  // track hours even when they aren't set up for that show type), as long as they're this department's.
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  const clockIn = fromInputValue(parsed.data.clockIn);
  const clockOut = onlyClockIn || !parsed.data.clockOut ? null : fromInputValue(parsed.data.clockOut);
  if (!onlyClockIn && !clockOut) return { error: "Pick the clock-out time, or check Only clock in." };
  if (clockOut && clockOut <= clockIn) return { error: "Clock out has to be after clock in." };

  const db = await getDb();
  if (!clockOut && (await openPunch(personId))) return { error: "They're already on the clock. Clock them out first." };

  // Link the scheduled shift this time covers, when there is one for that position.
  const [shift] = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(
      and(
        eq(shifts.personId, personId),
        eq(shifts.positionId, positionId),
        lt(shifts.startsAt, clockOut ?? addHours(clockIn, 3)),
        gt(shifts.endsAt, clockIn),
      ),
    )
    .limit(1);
  if (
    !(await insertPunch({
      personId,
      showTypeId,
      positionId,
      shiftId: shift?.id ?? null,
      clockIn,
      clockOut,
      notes: notes || null,
      source: "scheduler",
    }))
  )
    return { error: "They're already on the clock. Clock them out first." };
  await audit("punch.added", `Added clock time for ${await personName(personId)}: ${punchText(clockIn, clockOut)}.`, { personId });
  revalidatePath("/time-clock", "layout");
  return { ok: clockOut ? "Clock time added." : "Clocked in. They're on the clock now." };
}

const addHours = (local: string, n: number) => {
  const d = new Date(`${local.replace(" ", "T")}Z`);
  d.setUTCHours(d.getUTCHours() + n);
  return d.toISOString().slice(0, 19).replace("T", " ");
};

/** Approves finished clock-ins for payroll (one, or every checked row). */
export async function approvePunches(form: FormData) {
  await needPunches();
  const punchIds = [...new Set(form.getAll("punchIds").map((v) => id.parse(v)))];
  if (!punchIds.length) return;
  const db = await getDb();
  const done = await db
    .update(timePunches)
    .set({ approvedAt: nowLocal() })
    .where(and(inArray(timePunches.id, punchIds), isNotNull(timePunches.clockOut), isNull(timePunches.approvedAt)))
    .returning({ personId: timePunches.personId });
  if (done.length === 1)
    await audit("punch.approved", `Approved ${await personName(done[0].personId)}'s clock time.`, { personId: done[0].personId });
  else if (done.length) await audit("punch.approved", `Approved ${done.length} clock times.`);
  revalidatePath("/time-clock", "layout");
}

export async function unapprovePunch(form: FormData) {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  await needPunches();
  const db = await getDb();
  const [undone] = await db.update(timePunches).set({ approvedAt: null }).where(eq(timePunches.id, punchId)).returning();
  if (undone)
    await audit(
      "punch.unapproved",
      `Took back approval of ${await personName(undone.personId)}'s clock time, ${punchText(undone.clockIn, undone.clockOut)}.`,
      {
        personId: undone.personId,
      },
    );
  revalidatePath("/time-clock", "layout");
}

const ATTENDANCE_LABEL = { no_show: "a no-show", excused: "excused" } as const;

/**
 * Marks the person on a shift a no-show or excused, or clears the mark (Jake, 2026-11-13), from the Time Clock
 * or the Game Day Board. Only once the shift has started; a marked shift is left out of pay and season stats.
 */
export async function markAttendance(form: FormData) {
  const me = await requirePower("timeClock");
  const shiftId = id.parse(form.get("shiftId"));
  await requireHere(shifts, shiftId);
  const kind = z.enum(["no_show", "excused", "clear"]).parse(form.get("kind"));
  const note =
    z
      .string()
      .trim()
      .max(500)
      .parse(form.get("note") ?? "") || null;
  const db = await getDb();
  const [shift] = await db
    .select({ personId: shifts.personId, startsAt: shifts.startsAt, eventId: shifts.eventId, title: events.title })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, shiftId));
  if (!shift?.personId || shift.startsAt > nowLocal()) return;
  const now = nowLocal();
  await db
    .update(shifts)
    .set(
      kind === "clear"
        ? { attendance: null, attendanceNote: null, attendanceAt: null, attendanceById: null }
        : { attendance: kind, attendanceNote: note, attendanceAt: now, attendanceById: me.id },
    )
    .where(eq(shifts.id, shiftId));
  const who = await personName(shift.personId);
  await audit(
    kind === "clear" ? "attendance.cleared" : `attendance.${kind}`,
    kind === "clear"
      ? `Cleared the attendance mark for ${who} on ${shift.title} (${formatDay(shift.startsAt)}).`
      : `Marked ${who} ${ATTENDANCE_LABEL[kind]} for ${shift.title} (${formatDay(shift.startsAt)})${note ? `: ${note}` : "."}`,
    { personId: shift.personId, eventId: shift.eventId },
  );
  revalidatePath("/time-clock", "layout");
  revalidatePath("/game-day");
  revalidatePath(`/staff/${shift.personId}`);
}
