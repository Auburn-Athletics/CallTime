import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { rules } from "@/lib/rules";
import { getDb } from "@/db";
import { checklistProgress, positionChecklists } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { checkableItems, type ChecklistSection, type ChecklistVariant } from "@/lib/checklist-types";

// Position Checklists (Jake, 2026-12-08): the checklist for the position a person is working, with what they've ticked.

export type StoredChecklist = {
  id: number;
  positionId: number;
  variant: ChecklistVariant;
  title: string;
  sourceName: string;
  sections: ChecklistSection[];
  updatedAt: string;
};
export type ShiftChecklist = { title: string; sections: ChecklistSection[]; checked: string[]; notes: Record<string, string> };

export const parseSections = (json: string): ChecklistSection[] => {
  try {
    const list = JSON.parse(json);
    return Array.isArray(list) ? (list as ChecklistSection[]) : [];
  } catch {
    return [];
  }
};

export async function listChecklists(): Promise<StoredChecklist[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(positionChecklists)
    .where(await inDepartment(positionChecklists.departmentId));
  return rows.map((r) => ({
    id: r.id,
    positionId: r.positionId,
    variant: (r.variant === "linear" || r.variant === "digital" ? r.variant : "any") as ChecklistVariant,
    title: r.title,
    sourceName: r.sourceName,
    sections: parseSections(r.sections),
    updatedAt: r.updatedAt,
  }));
}

/** Linear shows use the linear sheet; everything else is digital. A sheet for "any" fits both. */
export const variantFor = (showTypeName: string | null | undefined): ChecklistVariant => (/linear/i.test(showTypeName ?? "") ? "linear" : "digital");

/** The checklist for a shift's position and show type: the one for its kind of show, else the one for any. */
export function checklistFor(all: StoredChecklist[], shift: { positionId: number; showTypeName?: string | null }): StoredChecklist | null {
  const mine = all.filter((c) => c.positionId === shift.positionId);
  const want = variantFor(shift.showTypeName);
  return mine.find((c) => c.variant === want) ?? mine.find((c) => c.variant === "any") ?? null;
}

/** The checklists, with what this person has ticked, for their shifts (nothing when the feature is off). */
export async function checklistsForShifts(
  shiftRows: { id: number; positionId: number; showTypeName?: string | null }[],
  personId: number,
): Promise<Map<number, ShiftChecklist>> {
  const out = new Map<number, ShiftChecklist>();
  if (!features().checklists || !shiftRows.length) return out;
  const all = await listChecklists();
  if (!all.length) return out;
  const mine = shiftRows.flatMap((s) => {
    const c = checklistFor(all, s);
    return c ? [{ shiftId: s.id, c }] : [];
  });
  if (!mine.length) return out;
  const db = await getDb();
  const rows = await db
    .select()
    .from(checklistProgress)
    .where(
      and(
        eq(checklistProgress.personId, personId),
        inArray(
          checklistProgress.shiftId,
          mine.map((m) => m.shiftId),
        ),
      ),
    );
  for (const { shiftId, c } of mine) {
    const own = rows.filter((r) => r.shiftId === shiftId);
    out.set(shiftId, {
      title: c.title,
      sections: c.sections,
      checked: own.filter((r) => r.note === null).map((r) => r.itemKey),
      notes: Object.fromEntries(own.filter((r) => r.note !== null).map((r) => [r.itemKey, r.note as string])),
    });
  }
  return out;
}

/** The keys of every item on a checklist (a tick for anything else is refused). */
export const validKeys = (sections: ChecklistSection[]) => new Set(checkableItems(sections).map((i) => i.key));

/** Ticks and notes are kept for 90 days (or what Admin settings › Your Data says) after they're made (the nightly job); returns how many went. */
export async function purgeOldChecklistProgress(): Promise<number> {
  const db = await getDb();
  const gone = await db
    .delete(checklistProgress)
    .where(lt(checklistProgress.checkedAt, sql`now() - make_interval(days => ${rules().checklistKeepDays})`))
    .returning({ id: checklistProgress.id });
  return gone.length;
}
