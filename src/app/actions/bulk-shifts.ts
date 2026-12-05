"use server";

// Bulk Edit on the Schedule (Jake, 2026-11-26): pick several shifts (or Select All for a day) and change them together.

import { requireHere } from "@/lib/department";
import { and, eq, gt, inArray, lt, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { positions, shifts } from "@/db/schema";
import { getEvents, listPeople, overHourLimit, type EventWithShifts, type ShiftRow } from "@/lib/data";
import { audit } from "@/lib/audit";
import { canSchedule, requireRole, staffShiftCheck } from "@/lib/permissions";
import { notify } from "@/lib/notify";
import { worksAt } from "@/lib/people";
import { addDays, dayKey, formatDay, formatTime } from "@/lib/time";
import { NOT_RELEASED, OUT_OF_SCOPE } from "./shared";

/** The most shifts one bulk change can touch. */
const MAX_BULK = 500;

const hm = z
  .string()
  .regex(/^\d{2}:\d{2}$/)
  .optional();

const bulkInput = z.object({
  shiftIds: z.array(z.number().int().positive()).min(1, "Pick at least one shift.").max(MAX_BULK),
  // Blank (undefined) means leave it as it is on each shift.
  callTime: hm,
  endTime: hm,
  positionId: z.number().int().positive().optional(),
  // "open" empties the shifts; a number puts that person on them.
  person: z.union([z.literal("open"), z.number().int().positive()]).optional(),
  // Post the empty ones as Open Shifts crew can pick up, or take them back down.
  pickup: z.enum(["yes", "no"]).optional(),
});

export type BulkEditInput = z.input<typeof bulkInput>;

type Loaded = { shift: ShiftRow; event: EventWithShifts };

/** The picked shifts, in this department, each with its game; checks the viewer schedules every one. */
async function loadPicked(shiftIds: number[]) {
  const viewer = await requireRole("scheduler");
  for (const shiftId of shiftIds) await requireHere(shifts, shiftId);
  const db = await getDb();
  const rows = await db.select({ id: shifts.id, eventId: shifts.eventId }).from(shifts).where(inArray(shifts.id, shiftIds));
  const games = await getEvents([...new Set(rows.map((r) => r.eventId))]);
  const picked: Loaded[] = games.flatMap((event) => event.shifts.filter((s) => shiftIds.includes(s.id)).map((shift) => ({ shift, event })));
  // Full-Time Staff edit only Training or Clock-In shifts (Dec 1 list, Jake).
  const mayEdit = await staffShiftCheck(viewer);
  for (const p of picked) {
    if (!canSchedule(viewer, p.event.showTypeId, p.shift.positionId)) return { viewer, picked, error: OUT_OF_SCOPE };
    if (!mayEdit(p.event.showTypeId)) return { viewer, picked, error: "As Full-Time Staff, you can edit only Training or Clock-In shifts." };
  }
  return { viewer, picked, error: null };
}

/** A time of day on the shift's own day; an end at or before the start runs past midnight. */
function at(day: string, time: string) {
  return `${day} ${time}:00`;
}

/** The new start and end for one shift, given the call and end times picked (either may be blank). */
function newTimes(shift: { startsAt: string; endsAt: string }, callTime?: string, endTime?: string) {
  const day = dayKey(shift.startsAt);
  const startsAt = callTime ? at(day, callTime) : shift.startsAt;
  let endsAt = shift.endsAt;
  if (endTime) {
    endsAt = at(day, endTime);
    if (endsAt <= startsAt) endsAt = at(addDays(day, 1), endTime);
  } else if (callTime && endsAt <= startsAt) {
    // Only the call time moved and now it's after the old end: keep the shift's length instead of going backwards.
    return { error: "A new call time is after one of the shifts' end times. Set an end time too." } as const;
  }
  return { startsAt, endsAt } as const;
}

/**
 * Changes every picked shift the same way: call time, end time, position, who's on it, and whether an empty one is
 * posted as an Open Shift. Anything left blank stays as it is on each shift. Like the crew picker, a changed shift goes
 * back to unpublished so Publish tells the crew; someone taken off a shift they could already see hears right away.
 */
export async function bulkEditShifts(raw: BulkEditInput): Promise<{ ok?: string; error?: string; changed?: number }> {
  const parsed = bulkInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Those changes don't look right." };
  const input = parsed.data;
  const shiftIds = [...new Set(input.shiftIds)];
  const nothing = !input.callTime && !input.endTime && !input.positionId && input.person === undefined && !input.pickup;
  if (nothing) return { error: "Change at least one thing, or press Cancel." };

  const { viewer, picked, error } = await loadPicked(shiftIds);
  if (error) return { error };
  if (!picked.length) return { error: "Those shifts are gone. Refresh the schedule." };

  if (input.positionId) {
    await requireHere(positions, input.positionId);
    for (const p of picked)
      if (!canSchedule(viewer, p.event.showTypeId, input.positionId)) return { error: "That position isn't in your Full-Time Staff permissions." };
  }

  // Work out each shift's new values first, so nothing is saved if one of them doesn't work.
  const roster = typeof input.person === "number" || input.positionId ? await listPeople() : [];
  if (typeof input.person === "number" && !roster.some((p) => p.id === input.person)) return { error: "That person isn't on active staff." };
  const plans: (Loaded & { startsAt: string; endsAt: string; personId: number | null; positionId: number; pickup: boolean })[] = [];
  for (const { shift, event } of picked) {
    const times =
      input.callTime || input.endTime ? newTimes(shift, input.callTime, input.endTime) : { startsAt: shift.startsAt, endsAt: shift.endsAt };
    if ("error" in times) return { error: times.error };
    const personId = input.person === undefined ? shift.personId : input.person === "open" ? null : input.person;
    const positionId = input.positionId ?? shift.positionId;
    const pickup = input.pickup && !personId ? input.pickup === "yes" : shift.pickup;
    plans.push({ shift, event, startsAt: times.startsAt, endsAt: times.endsAt, personId, positionId, pickup });
  }

  // Whoever ends up on a shift must be approved for its position on that show type, with certifications current.
  for (const p of plans) {
    if (!p.personId || (p.personId === p.shift.personId && p.positionId === p.shift.positionId)) continue;
    const person = roster.find((r) => r.id === p.personId);
    if (!person || !worksAt(person, p.positionId, p.event.showTypeId, dayKey(p.startsAt))) {
      const who = person ? `${person.firstName} ${person.lastName}` : "That person";
      return { error: `${who} isn't approved for that position on ${p.event.title}.` };
    }
  }

  // Nobody can be on two shifts at once: not two of the picked ones, and not a picked one and another shift.
  const db = await getDb();
  const placed = plans.filter(
    (p) => p.personId && (p.personId !== p.shift.personId || p.startsAt !== p.shift.startsAt || p.endsAt !== p.shift.endsAt),
  );
  for (const p of placed) {
    const clash = plans.find((o) => o !== p && o.personId === p.personId && o.startsAt < p.endsAt && o.endsAt > p.startsAt);
    if (clash)
      return { error: `${nameOf(p.personId!, roster)} would be on two of these shifts at once (${p.event.title} and ${clash.event.title}).` };
    const [other] = await db
      .select({ id: shifts.id })
      .from(shifts)
      .where(
        and(
          eq(shifts.personId, p.personId!),
          notInArray(shifts.id, shiftIds),
          lt(shifts.startsAt, p.endsAt),
          gt(shifts.endsAt, p.startsAt),
          inArray(shifts.status, ["offered", "confirmed"]),
        ),
      )
      .limit(1);
    if (other) return { error: `${nameOf(p.personId!, roster)} already works another shift during ${p.event.title}.` };
  }

  // Weekly hour limits hold here too (Dec 7 list, Jake): nobody is put over theirs by a bulk edit.
  const tooMany = await overHourLimit(
    placed.map((p) => ({
      personId: p.personId!,
      startsAt: p.startsAt,
      endsAt: p.endsAt,
      was: p.personId === p.shift.personId ? { startsAt: p.shift.startsAt, endsAt: p.shift.endsAt } : undefined,
    })),
  );
  if (tooMany.length) return { error: `Not saved. This would put ${tooMany.join(", ")} over their weekly hour limit.` };

  // Save it all together, or nothing.
  const told: { personId: number; title: string; positionName: string; startsAt: string; endsAt: string }[] = [];
  let changed = 0;
  const perGame = new Map<number, { title: string; count: number }>();
  await db.transaction(async (tx) => {
    for (const p of plans) {
      const s = p.shift;
      const personChanged = p.personId !== s.personId;
      const timesChanged = p.startsAt !== s.startsAt || p.endsAt !== s.endsAt;
      const positionChanged = p.positionId !== s.positionId;
      const pickupChanged = p.pickup !== s.pickup;
      if (!personChanged && !timesChanged && !positionChanged && !pickupChanged) continue;
      await tx
        .update(shifts)
        .set({
          startsAt: p.startsAt,
          endsAt: p.endsAt,
          positionId: p.positionId,
          pickup: p.pickup,
          publishedAt: null,
          ...(personChanged ? { personId: p.personId, status: p.personId ? ("confirmed" as const) : ("open" as const), ...NOT_RELEASED } : {}),
          ...(personChanged || timesChanged ? { seenAt: null } : {}),
        })
        .where(eq(shifts.id, s.id));
      changed++;
      const g = perGame.get(p.event.id) ?? { title: p.event.title, count: 0 };
      g.count++;
      perGame.set(p.event.id, g);
      if (personChanged && s.personId && s.publishedAt)
        told.push({ personId: s.personId, title: p.event.title, positionName: s.positionName, startsAt: s.startsAt, endsAt: s.endsAt });
    }
  });

  // Someone taken off a shift they could already see hears about it right away (as in the crew picker).
  for (const r of told)
    await notify(r.personId, "changed", {
      subject: "Your schedule changed",
      text: `You're no longer on ${r.title}, ${r.positionName}, ${formatDay(r.startsAt)} ${formatTime(r.startsAt)} – ${formatTime(r.endsAt)}.`,
    });

  const what = [
    input.callTime && `call ${formatTime(at("2000-01-01", input.callTime))}`,
    input.endTime && `end ${formatTime(at("2000-01-01", input.endTime))}`,
    input.positionId && `position ${(await db.select({ name: positions.name }).from(positions).where(eq(positions.id, input.positionId)))[0]?.name}`,
    input.person === "open" && "emptied",
    typeof input.person === "number" && `assigned ${nameOf(input.person, roster)}`,
    input.pickup === "yes" && "posted as Open Shifts",
    input.pickup === "no" && "taken off Open Shifts",
  ].filter(Boolean);
  for (const [eventId, g] of perGame)
    await audit("shifts.bulk_edited", `Bulk Edit on ${g.title}: ${g.count} ${g.count === 1 ? "shift" : "shifts"}, ${what.join(", ")}.`, { eventId });

  revalidatePath("/", "layout");
  if (!changed) return { ok: "Those shifts already looked like that. Nothing changed.", changed };
  return { ok: `Changed ${changed} ${changed === 1 ? "shift" : "shifts"}. Publish when you're ready to notify the crew.`, changed };
}

/** Deletes the picked shifts. People on published ones are told right away, as when the crew picker deletes a shift. */
export async function bulkDeleteShifts(raw: { shiftIds: number[] }): Promise<{ ok?: string; error?: string; changed?: number }> {
  const parsed = bulkInput.shape.shiftIds.safeParse(raw?.shiftIds);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Pick at least one shift." };
  const shiftIds = [...new Set(parsed.data)];
  const { picked, error } = await loadPicked(shiftIds);
  if (error) return { error };
  if (!picked.length) return { error: "Those shifts are gone. Refresh the schedule." };
  const db = await getDb();
  await db.delete(shifts).where(
    inArray(
      shifts.id,
      picked.map((p) => p.shift.id),
    ),
  );
  for (const { shift, event } of picked.filter((p) => p.shift.personId && p.shift.publishedAt))
    await notify(shift.personId!, "changed", {
      subject: "Your schedule changed",
      text: `You're no longer on ${event.title}, ${shift.positionName}, ${formatDay(shift.startsAt)} ${formatTime(shift.startsAt)} – ${formatTime(shift.endsAt)}.`,
    });
  const perGame = new Map<number, { title: string; count: number }>();
  for (const { event } of picked) perGame.set(event.id, { title: event.title, count: (perGame.get(event.id)?.count ?? 0) + 1 });
  for (const [eventId, g] of perGame)
    await audit("shifts.bulk_deleted", `Bulk Edit on ${g.title}: deleted ${g.count} ${g.count === 1 ? "shift" : "shifts"}.`, { eventId });
  revalidatePath("/", "layout");
  return { ok: `Deleted ${picked.length} ${picked.length === 1 ? "shift" : "shifts"}.`, changed: picked.length };
}

function nameOf(personId: number, roster: { id: number; firstName: string; lastName: string }[]) {
  const p = roster.find((r) => r.id === personId);
  return p ? `${p.firstName} ${p.lastName}` : `#${personId}`;
}
