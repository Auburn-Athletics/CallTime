import { features } from "@/lib/features";
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { staffNotes } from "@/db/schema";
import { currentDepartmentId } from "@/lib/department";
import { atLeast, type Viewer } from "@/lib/permissions";

export type StaffNote = { body: string; updatedByName: string | null; updatedAt: string };

/** Longest note, in characters. */
export const MAX_STAFF_NOTE = 2000;

/**
 * Private staff notes (Jake, 2026-11-20) for these people in this request's department, by person. The only place
 * the notes are read: anyone below Scheduler gets none, whatever page asks, so an employee can never be shown one.
 */
export async function staffNotesFor(v: Pick<Viewer, "role"> | null, personIds: number[]): Promise<Map<number, StaffNote>> {
  const ids = [...new Set(personIds)];
  if (!atLeast(v, "scheduler") || !ids.length) return new Map();
  // Full-Time Staff Access › Emails and Staff Notes (walkthrough, Dec 7): an administrator can keep notes to administrators.
  if (v?.role === "scheduler" && !features().staffContact) return new Map();
  const db = await getDb();
  const departmentId = (await currentDepartmentId()) ?? 1;
  const rows = await db
    .select({ personId: staffNotes.personId, body: staffNotes.body, updatedByName: staffNotes.updatedByName, updatedAt: staffNotes.updatedAt })
    .from(staffNotes)
    .where(and(eq(staffNotes.departmentId, departmentId), inArray(staffNotes.personId, ids)));
  return new Map(rows.map(({ personId, ...note }) => [personId, note]));
}

/**
 * Every staff note in this department, by person, for Staff › Employee Notes (Dec 1 list, Jake): administrators and
 * Full-Time Staff (Dec 2 list, Jake); employees get none here. Notes stay read in this file alone.
 */
export async function allStaffNotes(v: Pick<Viewer, "role"> | null): Promise<Map<number, StaffNote>> {
  if (!atLeast(v, "scheduler")) return new Map();
  const db = await getDb();
  const departmentId = (await currentDepartmentId()) ?? 1;
  const rows = await db
    .select({ personId: staffNotes.personId, body: staffNotes.body, updatedByName: staffNotes.updatedByName, updatedAt: staffNotes.updatedAt })
    .from(staffNotes)
    .where(eq(staffNotes.departmentId, departmentId));
  return new Map(rows.filter((r) => r.body.trim()).map(({ personId, ...note }) => [personId, note]));
}
