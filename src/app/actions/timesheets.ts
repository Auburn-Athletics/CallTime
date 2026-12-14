"use server";

import { departmentForNew, requireHere, requirePeopleHere } from "@/lib/department";
import { and, eq, gt, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { events, positions, shifts, showTypes, timePunches } from "@/db/schema";
import { openPunch } from "@/lib/data";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { requirePower, type Viewer } from "@/lib/permissions";
import { workedHours } from "@/lib/clock";
import { isLocked, lockedMessage, lockedThrough, mayActOnOwn, overlappingPunch, OWN_TIME, withPunchLock } from "@/lib/payroll-rules";
import { formatDay, formatTime, fromInputValue, instantAt, nowLocal, repeatedOffsets, toDate, toLocal } from "@/lib/time";

import { id, needPunches, personName, clockInOrOut, insertPunch } from "./shared";

type Result = { error?: string; ok?: string } | null;

/** An <input type="datetime-local"> value: "2026-11-01T01:30", seconds optional, and a real date. */
const DATETIME = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)
  .refine((v) => !Number.isNaN(toDate(v).getTime()) && toLocal(toDate(v)) === fromInputValue(v));

/**
 * The offset to save with a time typed by hand: on the night clocks fall back, the repeated hour's second pass when
 * that box was checked; otherwise none, which reads as the first pass (migration 0063).
 */
const typedOffset = (local: string, secondPass: boolean) => (secondPass ? (repeatedOffsets(local)?.second ?? null) : null);

/** Whether clock-out is after clock-in, counting which pass of the repeated hour each is on. */
const outAfterIn = (clockIn: string, inOffset: number | null, clockOut: string, outOffset: number | null) =>
  instantAt(clockOut, outOffset) > instantAt(clockIn, inOffset);

/**
 * An administrator clocking someone in or out by hand from the Time Clock tab. The button says which (security
 * review, 2026-11-18), so a double tap or an old page can't do the opposite.
 */
export async function clockForPerson(form: FormData): Promise<Result> {
  // Clocking someone else in or out is for administrators only.
  const me = await requirePower("timeClock");
  const personId = id.parse(form.get("personId"));
  await requirePeopleHere(personId);
  const intent = z.enum(["in", "out"]).safeParse(form.get("intent")).data;
  if (!intent) return { error: "Pick Clock In or Clock Out." };
  if (!(await mayActOnOwn(me, [personId]))) return { error: OWN_TIME };
  return clockInOrOut(personId, intent, "scheduler");
}

/** A scheduler correcting a punch's times. */
export async function updatePunch(form: FormData): Promise<Result> {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  const me = await needPunches();
  const parsed = z
    .object({ clockIn: DATETIME, clockOut: DATETIME.optional(), notes: z.string().trim().max(2000).optional() })
    .safeParse(Object.fromEntries([...form.entries()].filter(([k, v]) => v !== "" && k !== "punchId")));
  if (!parsed.success) return { error: "Enter the clock in (and clock out, if they've left) as a date and time." };
  const clockIn = fromInputValue(parsed.data.clockIn);
  const clockOut = parsed.data.clockOut ? fromInputValue(parsed.data.clockOut) : null;
  const notes = parsed.data.notes || null;
  const db = await getDb();
  const [before] = await db.select().from(timePunches).where(eq(timePunches.id, punchId));
  if (!before) return { error: "That clock-in was deleted." };
  if (!(await mayActOnOwn(me, [before.personId]))) return { error: OWN_TIME };
  const through = await lockedThrough(before.departmentId);
  if (isLocked(before.clockIn, through) || isLocked(clockIn, through)) return { error: lockedMessage(through!) };
  // A time left as it was keeps the offset recorded when it was punched; a changed one was typed, so it has none
  // unless the repeated hour's second pass was checked.
  // When the Fix form showed the "second time" box (the time is in the repeated hour), what it says wins.
  const offsetFor = (field: "clockIn" | "clockOut", local: string, was: string | null, wasOffset: number | null) =>
    form.has(`${field}SecondPassShown`)
      ? typedOffset(local, form.get(`${field}SecondPass`) === "on")
      : local === was
        ? wasOffset
        : typedOffset(local, form.get(`${field}SecondPass`) === "on");
  const clockInOffset = offsetFor("clockIn", clockIn, before.clockIn, before.clockInOffset);
  const clockOutOffset = clockOut == null ? null : offsetFor("clockOut", clockOut, before.clockOut, before.clockOutOffset);
  if (clockOut && !outAfterIn(clockIn, clockInOffset, clockOut, clockOutOffset)) return { error: "Clock out has to be after clock in." };
  // Changed times need a fresh approval; a notes-only edit keeps it.
  const timesChanged =
    before.clockIn !== clockIn || before.clockOut !== clockOut || before.clockInOffset !== clockInOffset || before.clockOutOffset !== clockOutOffset;
  let saved: "ok" | "open" | "overlap";
  try {
    saved = await withPunchLock(before.personId, async (tx) => {
      if (timesChanged && (await overlappingPunch(tx, { personId: before.personId, clockIn, clockOut, exceptId: punchId }))) return "overlap";
      await tx
        .update(timePunches)
        .set({ clockIn, clockOut, clockInOffset, clockOutOffset, notes, ...(timesChanged ? { approvedAt: null } : {}) })
        .where(eq(timePunches.id, punchId));
      return "ok";
    });
  } catch (error) {
    // Emptying the clock-out while they have another clock-in open would put them on the clock twice.
    if (!isUniqueViolation(error)) throw error;
    saved = "open";
  }
  if (saved === "open") return { error: "They're on the clock with another clock-in. Clock them out of that one first, or add a clock-out here." };
  if (saved === "overlap") return { error: "Those times overlap another of their clock-ins. Fix or delete that one first." };
  const who = await personName(before.personId);
  if (timesChanged)
    await audit(
      "punch.edited",
      `Changed ${who}'s clock time from ${punchWithHours(before)} to ${punchWithHours({ clockIn, clockOut, clockInOffset, clockOutOffset, breakSeconds: before.breakSeconds })}${before.approvedAt ? ", taking back its approval" : ""}.`,
      { personId: before.personId },
    );
  else if ((before.notes ?? null) !== notes)
    await audit("punch.notes", `Changed the notes on ${who}'s clock time, ${punchText(clockIn, clockOut)}.`, { personId: before.personId });
  revalidatePath("/time-clock", "layout");
  return { ok: "Saved." };
}

/** What every change to an existing punch checks: it's someone else's (or the only administrator's), and its pay period is open. */
async function punchProblem(me: Viewer, punch: { personId: number; clockIn: string; departmentId: number }): Promise<string | null> {
  if (!(await mayActOnOwn(me, [punch.personId]))) return OWN_TIME;
  const through = await lockedThrough(punch.departmentId);
  return isLocked(punch.clockIn, through) ? lockedMessage(through!) : null;
}

export async function deletePunch(form: FormData): Promise<Result> {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  const me = await needPunches();
  const db = await getDb();
  const [punch] = await db.select().from(timePunches).where(eq(timePunches.id, punchId));
  if (!punch) return { error: "That clock-in was already deleted." };
  const problem = await punchProblem(me, punch);
  if (problem) return { error: problem };
  const [gone] = await db.delete(timePunches).where(eq(timePunches.id, punchId)).returning();
  if (gone)
    await audit(
      "punch.deleted",
      `Deleted ${await personName(gone.personId)}'s clock time, ${punchWithHours(gone)}${gone.approvedAt ? ", which was approved" : ""}.`,
      { personId: gone.personId },
    );
  revalidatePath("/time-clock", "layout");
  return { ok: "Deleted." };
}

const punchText = (clockIn: string, clockOut: string | null) =>
  `${formatDay(clockIn)} ${formatTime(clockIn)} – ${clockOut ? formatTime(clockOut) : "still on the clock"}`;

/** "Mon, Nov 16 9a – 1p (4.00 hrs)", for activity entries about clock time. */
const punchWithHours = (p: Parameters<typeof workedHours>[0]) =>
  `${punchText(p.clockIn, p.clockOut)}${p.clockOut ? ` (${workedHours(p, p.clockOut).toFixed(2)} hrs)` : ""}`;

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
      clockIn: DATETIME,
      clockOut: DATETIME.optional(),
      onlyClockIn: z.literal("on").optional(),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => v !== "")));
  if (!parsed.success) return { error: "Pick the employee, show type, position, and times." };
  const { personId, showTypeId, positionId, notes, onlyClockIn } = parsed.data;
  const me = await requirePower("timeClock");
  await requirePeopleHere(personId);
  // Any show type and position can be picked (Jake, 2026-11-03: Linear and Football Videoboard crews clock in to
  // track hours even when they aren't set up for that show type), as long as they're this department's.
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  if (!(await mayActOnOwn(me, [personId]))) return { error: OWN_TIME };
  const clockIn = fromInputValue(parsed.data.clockIn);
  const clockOut = onlyClockIn || !parsed.data.clockOut ? null : fromInputValue(parsed.data.clockOut);
  if (!onlyClockIn && !clockOut) return { error: "Pick the clock-out time, or check Only clock in." };
  const clockInOffset = typedOffset(clockIn, form.get("clockInSecondPass") === "on");
  const clockOutOffset = clockOut ? typedOffset(clockOut, form.get("clockOutSecondPass") === "on") : null;
  if (clockOut && !outAfterIn(clockIn, clockInOffset, clockOut, clockOutOffset)) return { error: "Clock out has to be after clock in." };
  const through = await lockedThrough(await departmentForNew());
  if (isLocked(clockIn, through)) return { error: lockedMessage(through!) };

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
  const saved = await insertPunch({
    personId,
    showTypeId,
    positionId,
    shiftId: shift?.id ?? null,
    clockIn,
    clockOut,
    clockInOffset,
    clockOutOffset,
    notes: notes || null,
    source: "scheduler",
  });
  if (saved === "open") return { error: "They're already on the clock. Clock them out first." };
  if (saved === "overlap") return { error: "That time overlaps clock time they already have. Fix or delete that one first." };
  await audit(
    "punch.added",
    `Added clock time for ${await personName(personId)}: ${punchWithHours({ clockIn, clockOut, clockInOffset, clockOutOffset })}.`,
    {
      personId,
    },
  );
  revalidatePath("/time-clock", "layout");
  return { ok: clockOut ? "Clock time added." : "Clocked in. They're on the clock now." };
}

const addHours = (local: string, n: number) => {
  const d = new Date(`${local.replace(" ", "T")}Z`);
  d.setUTCHours(d.getUTCHours() + n);
  return d.toISOString().slice(0, 19).replace("T", " ");
};

/**
 * Approves finished clock-ins for payroll (one, or every checked row). Nobody approves their own time (the only
 * administrator excepted), nor time in a closed pay period: those are left out, and the reply says how many.
 */
export async function approvePunches(form: FormData): Promise<Result & { approvedIds?: number[] }> {
  const me = await needPunches();
  const punchIds = [...new Set(form.getAll("punchIds").map((v) => id.parse(v)))];
  if (!punchIds.length) return { error: "Pick the clock times to approve." };
  await requireHere(timePunches, ...punchIds);
  const db = await getDb();
  const rows = await db.select().from(timePunches).where(inArray(timePunches.id, punchIds));
  const ownOk = await mayActOnOwn(me, [me.id]);
  const through = new Map<number, string | null>();
  for (const d of new Set(rows.map((r) => r.departmentId))) through.set(d, await lockedThrough(d));
  const own = rows.filter((r) => r.personId === me.id && !ownOk);
  const closed = rows.filter((r) => !own.includes(r) && isLocked(r.clockIn, through.get(r.departmentId) ?? null));
  const allowed = rows.filter((r) => !own.includes(r) && !closed.includes(r)).map((r) => r.id);
  const done = allowed.length
    ? await db
        .update(timePunches)
        .set({ approvedAt: nowLocal() })
        .where(and(inArray(timePunches.id, allowed), isNotNull(timePunches.clockOut), isNull(timePunches.approvedAt)))
        .returning()
    : [];
  // One entry each, with the hours, so each person's activity shows exactly what was approved.
  for (const p of done)
    await audit("punch.approved", `Approved ${await personName(p.personId)}'s clock time, ${punchWithHours(p)}.`, { personId: p.personId });
  revalidatePath("/time-clock", "layout");
  const skipped = [
    own.length && `${own.length} of your own (another administrator has to approve ${own.length === 1 ? "it" : "them"})`,
    closed.length && `${closed.length} in a closed pay period`,
  ].filter(Boolean);
  const approved = `Approved ${done.length} clock ${done.length === 1 ? "time" : "times"}.`;
  const approvedIds = done.map((d) => d.id);
  if (!skipped.length) return { ok: approved, approvedIds };
  const note = `Skipped ${skipped.join(" and ")}.`;
  return done.length ? { ok: `${approved} ${note}`, approvedIds } : { error: note };
}

/**
 * Undo for Approve Selected (Dec 1 list, Jake): takes approval back from the clock times that batch approved. Times that
 * have changed since, or sit in a pay period that has closed in the meantime, are left as they are.
 */
export async function undoApprovePunches(form: FormData): Promise<Result> {
  const me = await needPunches();
  const punchIds = [...new Set(form.getAll("punchIds").map((v) => id.parse(v)))];
  if (!punchIds.length) return { error: "Nothing to undo." };
  await requireHere(timePunches, ...punchIds);
  const db = await getDb();
  const rows = await db
    .select()
    .from(timePunches)
    .where(and(inArray(timePunches.id, punchIds), isNotNull(timePunches.approvedAt)));
  const undone: number[] = [];
  for (const r of rows) {
    if (await punchProblem(me, r)) continue;
    const [u] = await db
      .update(timePunches)
      .set({ approvedAt: null })
      .where(and(eq(timePunches.id, r.id), isNotNull(timePunches.approvedAt)))
      .returning();
    if (u) {
      undone.push(u.id);
      await audit("punch.unapproved", `Undid approval of ${await personName(u.personId)}'s clock time, ${punchWithHours(u)}.`, {
        personId: u.personId,
      });
    }
  }
  revalidatePath("/time-clock", "layout");
  return undone.length
    ? { ok: `Took back ${undone.length} ${undone.length === 1 ? "approval" : "approvals"}.` }
    : { error: "Nothing could be undone: those times were already changed or their pay period is closed." };
}

export async function unapprovePunch(form: FormData): Promise<Result> {
  const punchId = id.parse(form.get("punchId"));
  await requireHere(timePunches, punchId);
  const me = await needPunches();
  const db = await getDb();
  const [punch] = await db.select().from(timePunches).where(eq(timePunches.id, punchId));
  if (!punch) return { error: "That clock-in was deleted." };
  const problem = await punchProblem(me, punch);
  if (problem) return { error: problem };
  const [undone] = await db
    .update(timePunches)
    .set({ approvedAt: null })
    .where(and(eq(timePunches.id, punchId), isNotNull(timePunches.approvedAt)))
    .returning();
  if (undone)
    await audit("punch.unapproved", `Took back approval of ${await personName(undone.personId)}'s clock time, ${punchWithHours(undone)}.`, {
      personId: undone.personId,
    });
  revalidatePath("/time-clock", "layout");
  return { ok: "Approval taken back." };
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
  if (!shift?.personId) return { error: "That shift has no one on it." };
  if (shift.startsAt > nowLocal()) return { error: "That shift hasn't started yet, so it can't be marked." };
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
  // Said back to the person who pressed the button (Dec 13 list, Jake: No-show and Excused gave no confirmation).
  return {
    ok: kind === "clear" ? `Cleared the mark for ${who}.` : `Marked ${who} ${ATTENDANCE_LABEL[kind]} for ${shift.title}.`,
  };
}
