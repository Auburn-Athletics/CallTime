"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { timeCorrections, timePunches } from "@/db/schema";
import { audit } from "@/lib/audit";
import { CORRECTION_DAYS } from "@/lib/data/corrections";
import { isUniqueViolation } from "@/lib/db-errors";
import { requireHere } from "@/lib/department";
import { requirePower } from "@/lib/permissions";
import { isLocked, lockedMessage, lockedThrough, mayActOnOwn, overlappingPunch, OWN_TIME, withPunchLock } from "@/lib/payroll-rules";
import { currentPerson } from "@/lib/session";
import { addDays, formatTime, fromInputValue, nowLocal, toDate, toLocal } from "@/lib/time";
import { id } from "./shared";

type Result = { error?: string; ok?: string } | null;

const DATETIME = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/)
  .refine((v) => !Number.isNaN(toDate(v).getTime()) && toLocal(toDate(v)) === fromInputValue(v));

/** The longest a shift's clock-out can be after its clock-in for a request. */
const MOST_HOURS = 24;

/**
 * Forgot to Clock Out (walkthrough build, 2026-12-21): the signed-in employee asks for the clock-out time they forgot, on
 * one of their own clock-ins from the last two weeks. Nothing changes until an administrator approves it.
 */
export async function requestClockOutFix(_prev: Result, form: FormData): Promise<Result> {
  const me = await currentPerson();
  if (!me) return { error: "Sign in again, then send the request." };
  const punchId = id.safeParse(form.get("punchId"));
  const when = DATETIME.safeParse(String(form.get("clockOut") ?? ""));
  if (!punchId.success) return { error: "Pick the clock-in you forgot to end." };
  if (!when.success) return { error: "Enter the time you actually left, as a date and time." };
  const note =
    z
      .string()
      .trim()
      .max(500)
      .safeParse(String(form.get("note") ?? "")).data || null;
  const clockOut = fromInputValue(when.data);
  const db = await getDb();
  const [punch] = await db
    .select()
    .from(timePunches)
    .where(and(eq(timePunches.id, punchId.data), eq(timePunches.personId, me.id)));
  if (!punch) return { error: "That clock-in isn't yours." };
  if (punch.clockIn < `${addDays(nowLocal().slice(0, 10), -CORRECTION_DAYS)} 00:00:00`)
    return { error: `That was more than ${CORRECTION_DAYS} days ago. Ask an administrator to fix it.` };
  if (clockOut <= punch.clockIn) return { error: "The time you left has to be after you clocked in." };
  if (clockOut > nowLocal()) return { error: "That time hasn't happened yet." };
  if (Date.parse(`${clockOut.replace(" ", "T")}Z`) - Date.parse(`${punch.clockIn.replace(" ", "T")}Z`) > MOST_HOURS * 3_600_000)
    return { error: `That is more than ${MOST_HOURS} hours after you clocked in. Check the time.` };
  if (punch.approvedAt) return { error: "That time sheet is already approved. Ask an administrator to change it." };
  const through = await lockedThrough(punch.departmentId);
  if (isLocked(punch.clockIn, through)) return { error: lockedMessage(through!) };
  try {
    await db.insert(timeCorrections).values({ departmentId: punch.departmentId, personId: me.id, punchId: punch.id, clockOutAt: clockOut, note });
  } catch (error) {
    if (isUniqueViolation(error)) return { error: "You already asked about that clock-in. An administrator will look at it." };
    throw error;
  }
  await audit("punch.fix_requested", `${me.firstName} ${me.lastName} asked to end a clock-in at ${formatTime(clockOut)}.`, { personId: me.id }, me);
  revalidatePath("/", "layout");
  return { ok: "Sent. An administrator will check it and fix your time sheet." };
}

/** An administrator approves a request: the clock-out is set, and the time sheet is approved as usual afterward. */
export async function approveCorrection(form: FormData): Promise<Result> {
  const me = await requirePower("timeClock");
  const correctionId = id.parse(form.get("correctionId"));
  await requireHere(timeCorrections, correctionId);
  const db = await getDb();
  const [c] = await db.select().from(timeCorrections).where(eq(timeCorrections.id, correctionId));
  if (!c || c.status !== "open") return { error: "That request was already answered." };
  if (!c.punchId) return { error: "That clock-in was deleted." };
  if (!(await mayActOnOwn(me, [c.personId]))) return { error: OWN_TIME };
  const [punch] = await db.select().from(timePunches).where(eq(timePunches.id, c.punchId));
  if (!punch) return { error: "That clock-in was deleted." };
  const through = await lockedThrough(punch.departmentId);
  if (isLocked(punch.clockIn, through) || isLocked(c.clockOutAt, through)) return { error: lockedMessage(through!) };
  const result = await withPunchLock(punch.personId, async (tx) => {
    if (await overlappingPunch(tx, { personId: punch.personId, clockIn: punch.clockIn, clockOut: c.clockOutAt, exceptId: punch.id }))
      return "overlap";
    // The offset recorded for a live clock-out is dropped: this time was typed, so it reads the first pass of a repeated hour.
    await tx
      .update(timePunches)
      .set({ clockOut: c.clockOutAt, clockOutOffset: null, breakStartedAt: null, approvedAt: null })
      .where(eq(timePunches.id, punch.id));
    await tx.update(timeCorrections).set({ status: "approved", decidedById: me.id, decidedAt: nowLocal() }).where(eq(timeCorrections.id, c.id));
    return "ok";
  });
  if (result === "overlap") return { error: "That time overlaps another of their clock-ins. Fix that one first." };
  await audit("punch.fix_approved", `Approved a clock-out at ${formatTime(c.clockOutAt)} for a forgotten clock-out.`, { personId: c.personId });
  revalidatePath("/", "layout");
  return { ok: "Clock-out set. Approve the time sheet when it looks right." };
}

export async function declineCorrection(form: FormData): Promise<Result> {
  const me = await requirePower("timeClock");
  const correctionId = id.parse(form.get("correctionId"));
  await requireHere(timeCorrections, correctionId);
  const db = await getDb();
  const done = await db
    .update(timeCorrections)
    .set({ status: "declined", decidedById: me.id, decidedAt: nowLocal() })
    .where(and(eq(timeCorrections.id, correctionId), eq(timeCorrections.status, "open")))
    .returning({ personId: timeCorrections.personId });
  if (!done.length) return { error: "That request was already answered." };
  await audit("punch.fix_declined", "Declined a forgotten clock-out request.", { personId: done[0].personId });
  revalidatePath("/", "layout");
  return { ok: "Declined." };
}
