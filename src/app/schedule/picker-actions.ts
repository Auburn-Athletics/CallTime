"use server";

import { eligibleByPosition, getEvent, lateByPosition, listPeople, onShowByPosition, weekHours } from "@/lib/data";
import { canSchedule, isAdmin, requireRole } from "@/lib/permissions";
import { weeklyLimits } from "@/lib/settings";
import { dayKey } from "@/lib/time";
import type { CrewHours } from "@/components/crew-picker";

/**
 * What the crew picker needs for one position on one game, so the schedule's
 * Positions view can open it straight from a shift block (Jake, 2026-10-13)
 * instead of going to the game page first. Mirrors the game page's picker.
 */
export async function loadCrewPicker(eventId: number, positionId: number) {
  const viewer = await requireRole("scheduler");
  const event = await getEvent(eventId);
  if (!event || !canSchedule(viewer, event.showTypeId, positionId)) return null;
  const shifts = event.shifts.filter((s) => s.positionId === positionId);
  if (!shifts.length) return null;
  // Open shifts posted for pickup and not taken count separately, as on the game page.
  const posted = shifts.filter((s) => s.pickup && !s.personId);
  const rows = shifts.filter((s) => !(s.pickup && !s.personId));
  const [eligible, late, onShow] = await Promise.all([
    eligibleByPosition(event).then((r) => r[positionId] ?? []),
    lateByPosition(event).then((r) => r[positionId] ?? []),
    onShowByPosition(event).then((r) => r[positionId] ?? []),
  ]);
  const staff = await listPeople({ includeInactive: true });
  const ids = [...new Set([...[...eligible, ...late, ...onShow].map((p) => p.id), ...shifts.flatMap((s) => (s.personId ? [s.personId] : []))])];
  const [week, limits] = await Promise.all([weekHours(ids, dayKey(event.callTime)), weeklyLimits()]);
  const hours: CrewHours = Object.fromEntries(
    ids.map((id) => {
      const p = staff.find((x) => x.id === id);
      return [id, { week: week.get(id) ?? 0, limit: p ? (p.weeklyHourLimit ?? limits[p.type]) : null }];
    }),
  );
  return {
    eventId,
    positionId,
    positionName: shifts[0].positionName,
    title: event.title,
    needed: rows.length,
    eligible,
    late,
    onShow,
    assignedIds: shifts.filter((s) => s.personId).map((s) => s.personId!),
    openCount: posted.length,
    hours,
    canPublish: isAdmin(viewer),
    callTime: rows[0]?.startsAt ?? event.callTime,
    endTime: rows[0]?.endsAt ?? event.endsAt,
  };
}

export type CrewPickerData = NonNullable<Awaited<ReturnType<typeof loadCrewPicker>>>;
