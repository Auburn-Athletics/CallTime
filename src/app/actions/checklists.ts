"use server";

import { and, eq, gt, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { checklistProgress, events, shifts, showTypes } from "@/db/schema";
import { actingPerson } from "@/lib/schedule-link";
import { features } from "@/lib/features";
import { checklistFor, listChecklists, validKeys } from "@/lib/checklists";
import { noteKey } from "@/lib/checklist-types";
import { nowLocal } from "@/lib/time";

// Ticking items and writing notes on a shift's checklist (Jake, 2026-12-08). Only the person on the shift can, for a
// published shift that hasn't ended, and only for items that are on its checklist.

type Reply = { ok: true } | { ok: false; error: string };

async function ownShift(shiftId: number, token?: string | null) {
  if (!features().checklists) return { error: "Checklists are turned off." } as const;
  const me = await actingPerson(token);
  if (!me) return { error: "Sign in to use the checklist." } as const;
  const db = await getDb();
  const [row] = await db
    .select({ id: shifts.id, positionId: shifts.positionId, showTypeName: showTypes.name })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(and(eq(shifts.id, shiftId), eq(shifts.personId, me.id), isNotNull(shifts.publishedAt), gt(shifts.endsAt, nowLocal())));
  if (!row) return { error: "That isn't one of your upcoming shifts." } as const;
  const checklist = checklistFor(await listChecklists(), row);
  if (!checklist) return { error: "This shift has no checklist." } as const;
  return { error: undefined, me, checklist, db } as const;
}

/** Ticks or unticks one item. */
export async function tickChecklistItem(shiftId: number, itemKey: string, checked: boolean, token?: string | null): Promise<Reply> {
  const got = await ownShift(Number(shiftId), token);
  if (got.error !== undefined) return { ok: false, error: got.error };
  if (!validKeys(got.checklist.sections).has(String(itemKey)))
    return { ok: false, error: "That item is no longer on the checklist. Reload the page." };
  const { me, db } = got;
  if (checked) {
    await db
      .insert(checklistProgress)
      .values({ shiftId, personId: me.id, itemKey })
      .onConflictDoNothing({ target: [checklistProgress.shiftId, checklistProgress.personId, checklistProgress.itemKey] });
  } else {
    await db
      .delete(checklistProgress)
      .where(and(eq(checklistProgress.shiftId, shiftId), eq(checklistProgress.personId, me.id), eq(checklistProgress.itemKey, itemKey)));
  }
  return { ok: true };
}

/** Saves what's typed in a Notes box (empty clears it). */
export async function saveChecklistNote(shiftId: number, key: string, text: string, token?: string | null): Promise<Reply> {
  const got = await ownShift(Number(shiftId), token);
  if (got.error !== undefined) return { ok: false, error: got.error };
  const wanted = String(key);
  if (!got.checklist.sections.some((s) => s.notes && noteKey(s.heading) === wanted))
    return { ok: false, error: "That Notes box is no longer on the checklist. Reload the page." };
  const body = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .slice(0, 2000);
  const { me, db } = got;
  if (!body.trim()) {
    await db
      .delete(checklistProgress)
      .where(and(eq(checklistProgress.shiftId, shiftId), eq(checklistProgress.personId, me.id), eq(checklistProgress.itemKey, wanted)));
  } else {
    await db
      .insert(checklistProgress)
      .values({ shiftId, personId: me.id, itemKey: wanted, note: body })
      .onConflictDoUpdate({
        target: [checklistProgress.shiftId, checklistProgress.personId, checklistProgress.itemKey],
        set: { note: body, checkedAt: new Date().toISOString() },
      });
  }
  return { ok: true };
}
