"use server";

import { eligibleByPosition, getEvent, lateByPosition, leftOutByPosition, listPeople, listShowTypes, onShowByPosition, weekHours } from "@/lib/data";
import { canManageGames, canSchedule, publishCheck, requireRole } from "@/lib/permissions";
import { payBasis, rateKindLabel } from "@/lib/pay";
import { audit } from "@/lib/audit";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { dayKey, formatTime } from "@/lib/time";
import { and, asc, eq, or } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLog, events, people, pickupRequests, shiftHistory } from "@/db/schema";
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
  const [eligible, late, onShow, leftOut] = await Promise.all([
    eligibleByPosition(event).then((r) => r[positionId] ?? []),
    lateByPosition(event).then((r) => r[positionId] ?? []),
    onShowByPosition(event).then((r) => r[positionId] ?? []),
    leftOutByPosition(event).then((r) => r[positionId] ?? []),
  ]);
  const staff = await listPeople({ includeInactive: true });
  const ids = [...new Set([...[...eligible, ...late, ...onShow].map((p) => p.id), ...shifts.flatMap((s) => (s.personId ? [s.personId] : []))])];
  const [week, limits] = await Promise.all([weekHours(ids, dayKey(event.callTime)), weeklyLimits()]);
  const hours: CrewHours = Object.fromEntries(
    ids.map((id) => {
      const p = staff.find((x) => x.id === id);
      return [id, { week: week.get(id) ?? 0, limit: p ? personLimit(p, limits, dayKey(event.callTime)) : null }];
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
    leftOut,
    assignedIds: shifts.filter((s) => s.personId).map((s) => s.personId!),
    seen: Object.fromEntries(shifts.filter((s) => s.personId).map((s) => [s.personId!, s.seenAt])),
    openCount: posted.length,
    hours,
    canPublish: (await publishCheck(viewer))(event.showTypeId, positionId),
    callTime: rows[0]?.startsAt ?? event.callTime,
    endTime: rows[0]?.endsAt ?? event.endsAt,
  };
}

export type CrewPickerData = NonNullable<Awaited<ReturnType<typeof loadCrewPicker>>>;

// The Activity log entries that can account for each kind of change.
const ACTIONS_FOR: Record<string, string[]> = {
  created: ["game.created", "shift.added", "crew.saved", "games.imported", "schedule.imported", "games.copied", "coverage.posted"],
  assigned: ["crew.saved", "shifts.bulk_edited", "schedule.imported", "games.copied", "shift.swapped"],
  removed: ["crew.saved", "shifts.bulk_edited", "games.crew_cleared", "shift.swapped"],
  times: ["crew.saved", "shifts.bulk_edited", "shift.times", "game.updated"],
  posted_open: ["crew.saved", "shifts.bulk_edited", "coverage.posted"],
  published: ["schedule.published", "crew.saved", "shift.swapped"],
  picked_up: ["shift.picked_up"],
  deleted: ["crew.saved", "shifts.bulk_deleted", "shift.removed", "game.deleted", "games.deleted"],
};

export type HistoryEntry = { at: string | null; text: string; by: string | null; note: string | null };

/**
 * Shift History from the crew picker's ⋯ menu (Jake, 2026-10-16): everything
 * that happened to this position's shifts on this game, oldest first, from the
 * shift_history trigger plus pickup requests. "By" comes from the Activity log
 * entry for the same game written within a few seconds.
 */
export async function loadShiftHistory(eventId: number, positionId: number): Promise<{ error?: string; entries?: HistoryEntry[] }> {
  const viewer = await requireRole("scheduler");
  const event = await getEvent(eventId);
  if (!event || !canSchedule(viewer, event.showTypeId, positionId)) return { error: "You can't see this shift's history." };
  const db = await getDb();
  const [rows, requests, crew, activity] = await Promise.all([
    db
      .select()
      .from(shiftHistory)
      .where(and(eq(shiftHistory.eventId, eventId), eq(shiftHistory.positionId, positionId)))
      .orderBy(asc(shiftHistory.id)),
    db
      .select()
      .from(pickupRequests)
      .where(and(eq(pickupRequests.eventId, eventId), eq(pickupRequests.positionId, positionId))),
    db.select({ id: people.id, name: people.name }).from(people),
    db
      .select({ at: auditLog.at, actorName: auditLog.actorName, action: auditLog.action, eventId: auditLog.eventId })
      .from(auditLog)
      .where(or(eq(auditLog.eventId, eventId), eq(auditLog.action, "schedule.published"))),
  ]);
  const name = (id: number | null) => (id ? (crew.find((p) => p.id === id)?.name ?? "Someone no longer on staff") : "Someone");
  const range = (detail: string | null) => {
    const [from, to] = (detail ?? "").split("|");
    return from && to ? `${formatTime(from)} – ${formatTime(to)}` : "";
  };
  const secs = (t: string) => Date.parse(t.replace(" ", "T") + "Z") / 1000;
  // Who did it, for changes made by schedulers: the nearest Activity entry of a matching kind within 10 seconds.
  const by = (at: string | null, kind: string) => {
    if (!at) return null;
    const actions = ACTIONS_FOR[kind] ?? [];
    const near = activity
      .filter((a) => actions.includes(a.action) && (a.eventId === eventId || a.action === "schedule.published"))
      .map((a) => ({ a, gap: Math.abs(secs(a.at) - secs(at)) }))
      .filter((x) => x.gap <= 10)
      .sort((x, y) => x.gap - y.gap)[0];
    return near?.a.actorName ?? null;
  };
  const entries: (HistoryEntry & { order: number })[] = rows.map((r) => {
    const who = name(r.personId);
    const [text, note, actor]: [string, string | null, boolean] =
      r.kind === "created"
        ? [`Shift created, ${range(r.detail)}`, null, true]
        : r.kind === "assigned"
          ? [r.at ? `${who} added to the shift` : `${who} was on the shift when history began`, null, true]
          : r.kind === "removed"
            ? [`${who} taken off the shift`, null, true]
            : r.kind === "times"
              ? [`Times changed to ${range(r.detail)}`, null, true]
              : r.kind === "posted_open"
                ? ["Posted as an open shift for crew to pick up", null, true]
                : r.kind === "published"
                  ? [r.personId ? `Published to ${who}` : "Published as an open spot", null, true]
                  : r.kind === "seen"
                    ? [`${who} saw the shift`, null, false]
                    : r.kind === "released"
                      ? [`${who} released the shift`, r.detail, false]
                      : r.kind === "taken_back"
                        ? [`${who} took the shift back`, null, false]
                        : r.kind === "picked_up"
                          ? [`${who} picked up the shift from ${name(r.otherPersonId)}`, null, true]
                          : r.kind === "deleted"
                            ? [`Shift deleted${r.personId ? ` (${who} was on it)` : ""}`, null, true]
                            : [r.kind, null, false];
    return { at: r.at, text, note, by: actor ? by(r.at, r.kind) : null, order: r.id };
  });
  for (const q of requests)
    entries.push({
      at: q.createdAt,
      text: `${name(q.personId)} asked to pick up the shift${q.status === "pending" ? "" : q.status === "approved" ? " (approved)" : " (declined)"}`,
      note: null,
      by: null,
      order: 0,
    });
  entries.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? "") || a.order - b.order);
  return { entries: entries.map(({ order, ...e }) => (void order, e)) };
}

export type ShowTypeChoice = { id: number; name: string; pays: string };

/**
 * Change Show Type from the crew picker's ⋯ menu (Jake, 2026-10-19): a game can
 * move show types after its crew is published, like a baseball game moved from
 * linear to digital for weather. The show types this person runs games for.
 */
export async function showTypeChoices(eventId: number): Promise<{ error?: string; current?: number | null; choices?: ShowTypeChoice[] }> {
  const viewer = await requireRole("scheduler");
  const event = await getEvent(eventId);
  if (!event || !canManageGames(viewer, event.showTypeId)) return { error: "You can't change this game's show type." };
  const types = await listShowTypes();
  return {
    current: event.showTypeId,
    choices: types.filter((t) => canManageGames(viewer, t.id)).map((t) => ({ id: t.id, name: t.name, pays: rateKindLabel(payBasis(t.name)) })),
  };
}

/** Moves one crew of a game to another show type. The crew and their shifts stay; pay follows the new show type. */
export async function changeShowType(eventId: number, showTypeId: number): Promise<{ error?: string; ok?: string }> {
  const viewer = await requireRole("scheduler");
  const event = await getEvent(eventId);
  if (!event || !canManageGames(viewer, event.showTypeId) || !canManageGames(viewer, showTypeId))
    return { error: "You can't move this game to that show type." };
  const types = await listShowTypes();
  const to = types.find((t) => t.id === showTypeId);
  if (!to) return { error: "That show type is gone. Refresh and try again." };
  if (event.showTypeId === showTypeId) return { ok: `It's already ${to.name}.` };
  const from = types.find((t) => t.id === event.showTypeId);
  const db = await getDb();
  await db.update(events).set({ showTypeId }).where(eq(events.id, eventId));
  await audit("game.show_type", `Moved ${event.title} from ${from?.name ?? "no show type"} to ${to.name}.`, { eventId });
  // No revalidatePath here: it would redraw the schedule and close the crew picker under the open box. The box refreshes the page when it closes.
  const pay = payBasis(from?.name) === payBasis(to.name) ? "" : ` Its crew is now paid the ${rateKindLabel(payBasis(to.name))} rate.`;
  return { ok: `Moved to ${to.name}.${pay}` };
}
