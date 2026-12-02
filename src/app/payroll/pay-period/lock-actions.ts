"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { departmentForNew } from "@/lib/department";
import { requireRole } from "@/lib/permissions";
import { lockUndo, lockedThrough, setLockedThrough, setLockUndo } from "@/lib/payroll-rules";
import { formatDay, today } from "@/lib/time";

type Result = { error?: string; ok?: string } | null;

const dayText = (day: string) => formatDay(`${day} 00:00:00`);

/**
 * Close Pay Period (security review, 2026-11-18): once payroll is sent, an administrator closes the pay period, and
 * clock times on or before its last day can't be added, changed, deleted, approved or unapproved. Reopening moves the
 * day back (or, blank, reopens everything). Both are in the activity log.
 */
export async function setPayPeriodLock(_prev: Result, form: FormData): Promise<Result> {
  await requireRole("admin");
  const through = String(form.get("through") ?? "").trim() || null;
  if (through && !/^\d{4}-\d{2}-\d{2}$/.test(through)) return { error: "Pick a day." };
  if (through && through >= today()) return { error: "Only a pay period that has ended can be closed." };
  const departmentId = await departmentForNew();
  const was = await lockedThrough(departmentId);
  if (was === through) return { ok: "Nothing changed." };
  await setLockedThrough(departmentId, through);
  await setLockUndo(departmentId, was);
  const closing = through != null && (was == null || through > was);
  await audit(
    closing ? "payroll.closed" : "payroll.reopened",
    closing
      ? `Closed pay periods through ${dayText(through)}${was ? ` (they were closed through ${dayText(was)})` : ""}. Clock times up to then can't be changed.`
      : `Reopened pay periods: ${through ? `now closed through ${dayText(through)}` : "none are closed"}${was ? ` (they were closed through ${dayText(was)})` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ok: closing ? `Closed through ${dayText(through)}.` : "Reopened." };
}

/**
 * Undo Close Pay Period (Dec 2 list, Jake): puts pay periods back to how they were before the last close or reopen.
 * One step back; the undo is in the activity log like the change it undoes.
 */
export async function undoPayPeriodLock(): Promise<Result> {
  await requireRole("admin");
  const departmentId = await departmentForNew();
  const back = await lockUndo(departmentId);
  if (!back) return { error: "There's nothing to undo." };
  const was = await lockedThrough(departmentId);
  await setLockedThrough(departmentId, back.day);
  await setLockUndo(departmentId, undefined);
  const closing = back.day != null && (was == null || back.day > was);
  await audit(
    closing ? "payroll.closed" : "payroll.reopened",
    `Undid the last change to pay periods: ${back.day ? `now closed through ${dayText(back.day)}` : "none are closed"}${was ? ` (they were closed through ${dayText(was)})` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ok: back.day ? `Back to closed through ${dayText(back.day)}.` : "Back to no closed pay periods." };
}
