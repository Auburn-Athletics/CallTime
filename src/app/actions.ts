"use server";

import {
  currentDepartmentId,
  departmentForNew,
  homeDepartment,
  inDepartment,
  requireHere,
  requirePeopleHere,
  tagTransaction,
} from "@/lib/department";
import { rules } from "@/lib/rules";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { features } from "@/lib/features";
import { loadMatchup, type MatchupResult } from "@/lib/matchup";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { forgetTimePrefs, getDb, type Queryable } from "@/db";
import {
  documents,
  events,
  employeeTypes,
  people,
  personPhotos,
  personPositions,
  personPositionShowTypes,
  personType,
  positions,
  shifts,
  showTypePositions,
  showTypes,
  timePunches,
  leaveRequests,
  pickupRequests,
  shiftReleases,
  unavailability,
  availabilitySlots,
  loginCodes,
  passwords,
} from "@/db/schema";
import {
  clockState,
  openShiftsFor,
  pickupCandidates,
  sentTo,
  releasedShifts,
  eligibleByPosition,
  lateByPosition,
  onShowByPosition,
  getEvent,
  getEventGroup,
  openPunch,
  personByScheduleToken,
  shiftToClockInto,
} from "@/lib/data";
import { parsePrefs, PREFS_COOKIE, type WidgetId } from "@/lib/dashboard-prefs";
import { parseShowColor } from "@/lib/show-colors";
import { parseRate } from "@/lib/money";
import { rateField, rateKinds, startingHourly, type RateKind, BUILT_IN_RATES, isBuiltInRate } from "@/lib/pay";
import { defaultCount } from "@/lib/positions";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { emailConfigured, sendEmail } from "@/lib/email";
import { canManageGames, canSchedule, isAdmin, PermissionError, publishCheck, requireRole, viewer, requirePower } from "@/lib/permissions";
import { notify, notifyAdmins } from "@/lib/notify";
import { notifySchedulers } from "@/lib/scheduler-alerts";
import { publishPosition } from "@/app/schedule/tools-actions";
import { currentPerson } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-token";
import { markCodeSignIn, safeNext, startSession } from "@/lib/auth";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { addDays, dayKey, formatDay, formatTime, fromInputValue, hoursBetween, nowLocal, toDate, toLocal, today } from "@/lib/time";
import { endBreakAt } from "@/lib/clock";
import { nearestPlace } from "@/lib/geo";
import { autoClockOut, dashboardDepartment, joinCode, newJoinCode, saveDashboardStart } from "@/lib/settings";
import { allowFromAddress } from "@/lib/rate-limit";

const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const id = z.coerce.number().int().positive();

// Permissions: every action below checks who is signed in (see lib/permissions).
// Actions from a crew member's My schedule link are allowed by the link itself.

const OUT_OF_SCOPE = "That show type or position isn't in your scheduler permissions.";

async function needGames(showTypeId: number | null) {
  const v = await requireRole("scheduler");
  if (!canManageGames(v, showTypeId)) throw new PermissionError(OUT_OF_SCOPE);
}

async function needSchedule(showTypeId: number | null, positionId: number | null) {
  const v = await requireRole("scheduler");
  if (!canSchedule(v, showTypeId, positionId)) throw new PermissionError(OUT_OF_SCOPE);
}

async function needShift(shiftId: number) {
  await requireHere(shifts, shiftId);
  const db = await getDb();
  const [row] = await db
    .select({ showTypeId: events.showTypeId, positionId: shifts.positionId })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, shiftId));
  await needSchedule(row?.showTypeId ?? null, row?.positionId ?? null);
}

/** Timesheets (approving, changing or deleting clock-ins) are for administrators only (Jake, 2026-10-13). */
async function needPunches() {
  await requirePower("timeClock");
}

const eventInput = z
  .object({
    title: z.string().trim().min(1, "Give the event a title"),
    showTypeId: z
      .string()
      .optional()
      .transform((v) => (v ? Number(v) : null)),
    sport: optional,
    venue: optional,
    outlet: optional,
    callTime: z.string().min(1).transform(fromInputValue),
    startsAt: z.string().min(1).transform(fromInputValue),
    endsAt: z.string().min(1).transform(fromInputValue),
    notes: optional,
  })
  .refine((e) => e.callTime <= e.startsAt && e.startsAt < e.endsAt, {
    message: "Call time must be before the start, and the start before the end",
  });

function fields(form: FormData) {
  return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
}

/**
 * Positions picked on the new-game form: a checked "pos-<id>" box with a
 * "count-<id>" number beside it.
 */
function pickedPositions(form: FormData, prefix = "") {
  return [...form.keys()]
    .filter((k) => k.startsWith(`pos${prefix}-`))
    .map((k) => {
      const positionId = id.parse(k.slice(`pos${prefix}-`.length));
      const count = z.coerce
        .number()
        .int()
        .min(1)
        .max(30)
        .catch(1)
        .parse(form.get(`count${prefix}-${positionId}`));
      return { positionId, count };
    });
}

const newGameInput = z
  .object({
    title: z.string().trim().min(1, "Give the game a name"),
    showTypeId: z.coerce.number().int().positive(),
    // A second crew on the same game, e.g. videoboard alongside broadcast.
    showTypeId2: z.coerce.number().int().positive().optional().catch(undefined),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    start: z.string().regex(/^\d{2}:\d{2}$/),
    // On air (the game's start); empty means it starts at call time.
    onAir: z
      .string()
      .regex(/^(\d{2}:\d{2})?$/)
      .optional(),
    end: z.string().regex(/^\d{2}:\d{2}$/),
    // The second crew's own call time, on air and end (Jake, 2026-10-13); empty means the same as the first crew's.
    start2: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional()
      .catch(undefined),
    onAir2: z
      .string()
      .regex(/^(\d{2}:\d{2})?$/)
      .optional()
      .catch(undefined),
    end2: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional()
      .catch(undefined),
    notes: optional,
  })
  .transform((g) => {
    const times = (start: string, onAir: string | undefined, end: string) => {
      const callTime = `${g.day} ${start}:00`;
      // Times earlier than the call time are after midnight.
      const at = (t: string) => `${t < start ? addDays(g.day, 1) : g.day} ${t}:00`;
      const endsAt = end === start ? `${addDays(g.day, 1)} ${end}:00` : at(end);
      const startsAt = onAir ? at(onAir) : callTime;
      return { callTime, startsAt: startsAt > endsAt ? callTime : startsAt, endsAt };
    };
    return {
      game: { title: g.title, showTypeId: g.showTypeId, notes: g.notes, ...times(g.start, g.onAir, g.end) },
      showTypeId2: g.showTypeId2 !== g.showTypeId ? g.showTypeId2 : undefined,
      times2: times(g.start2 ?? g.start, g.start2 ? g.onAir2 : g.onAir, g.end2 ?? g.end),
    };
  });

/** At most this many games from one New Game with Repeat. */
const MAX_REPEATS = 60;

/**
 * The days a new game happens, as day offsets from its first day: just that
 * day, or with repeatDays (weekdays 0-6) every one of those weekdays from the
 * first day through untilDay.
 */
function repeatDaysFrom(form: FormData, firstDay: string): number[] | { error: string } {
  const weekdays = [...new Set(form.getAll("repeatDays").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!weekdays.length) return [0];
  const until = String(form.get("untilDay") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < firstDay) return { error: "Pick the last day it repeats." };
  const offsets = [0];
  for (let n = 1, d = addDays(firstDay, 1); d <= until; n++, d = addDays(d, 1)) {
    if (weekdays.includes(toDate(d).getUTCDay())) offsets.push(n);
    if (offsets.length > MAX_REPEATS) return { error: `That repeats more than ${MAX_REPEATS} times. Pick an earlier last day.` };
  }
  return offsets;
}

/**
 * Creates a game from the schedule: show type, the positions it needs, times,
 * and notes for the crew. With a second show type (broadcast and videoboard on
 * one game) it creates one event per crew, linked by groupId, first crew first.
 */
export async function createEvent(form: FormData) {
  const { game, showTypeId2, times2 } = newGameInput.parse(fields(form));
  await requireHere(showTypes, game.showTypeId, showTypeId2);
  await needGames(game.showTypeId);
  if (showTypeId2) await needGames(showTypeId2);
  const db = await getDb();
  const crews = [
    { showTypeId: game.showTypeId, picked: pickedPositions(form), times: { callTime: game.callTime, startsAt: game.startsAt, endsAt: game.endsAt } },
  ];
  if (showTypeId2) crews.push({ showTypeId: showTypeId2, picked: pickedPositions(form, "2"), times: times2 });
  await requireHere(positions, ...crews.flatMap((c) => c.picked.map((p) => p.positionId)));
  // The sport picked for a show type with sports (Jake, 2026-10-29), saved on the game; a crew with none takes the other's.
  const sportOf = (key: string) =>
    String(form.get(key) ?? "")
      .trim()
      .slice(0, 40) || null;
  const sports = [sportOf("sport"), sportOf("sport2")];
  // Repeat (Jake, 2026-10-14, for weekly trainings): the same game on the picked weekdays through the last day.
  const days = repeatDaysFrom(form, dayKey(game.callTime));
  if ("error" in days) throw new Error(days.error);
  const shift = (ts: string, n: number) => `${addDays(ts.slice(0, 10), n)}${ts.slice(10)}`;
  const moved = (t: { callTime: string; startsAt: string; endsAt: string }, n: number) => ({
    callTime: shift(t.callTime, n),
    startsAt: shift(t.startsAt, n),
    endsAt: shift(t.endsAt, n),
  });
  // New games go in this department (the show type's, when it has one: migration 0056).
  const departmentId = await departmentForNew();
  // All games, crews and shifts are saved together, or none are.
  const ids = await db.transaction(async (tx) => {
    const ids: number[] = [];
    for (const offset of days) {
      let groupId: number | null = null;
      for (const [i, crew] of crews.entries()) {
        const times = moved(crew.times, offset);
        const sport = sports[i] ?? sports[1 - i] ?? null;
        const [{ id: eventId }]: { id: number }[] = await tx
          .insert(events)
          .values({ ...game, ...times, showTypeId: crew.showTypeId, groupId, departmentId, ...(sport ? { sport } : {}) })
          .returning({ id: events.id });
        if (crews.length > 1 && groupId == null) {
          groupId = eventId;
          await tx.update(events).set({ groupId }).where(eq(events.id, eventId));
        }
        ids.push(eventId);
        const newShifts = crew.picked.flatMap((p) =>
          Array.from({ length: p.count }, () => ({ eventId, positionId: p.positionId, startsAt: times.callTime, endsAt: times.endsAt })),
        );
        if (newShifts.length) await tx.insert(shifts).values(newShifts);
      }
    }
    return ids;
  });
  await audit(
    "game.created",
    `Added ${game.title}, ${formatDay(game.callTime)} ${formatTime(game.callTime)}${crews.length > 1 ? " (two crews)" : ""}${
      days.length > 1 ? `, repeating ${days.length} times through ${formatDay(shift(game.callTime, days[days.length - 1]))}` : ""
    }.`,
    { eventId: ids[0] },
  );
  revalidatePath("/", "layout");
  // From the schedule's + (Jake, 2026-10-14) the scheduler stays on the schedule.
  if (form.get("stay")) return;
  redirect(`/events/${ids[0]}`);
}

export async function updateEvent(form: FormData) {
  const eventId = id.parse(form.get("id"));
  await requireHere(events, eventId);
  const data = eventInput.parse(fields(form));
  await requireHere(showTypes, data.showTypeId);
  const db = await getDb();
  const [before] = await db.select().from(events).where(eq(events.id, eventId));
  await needGames(before?.showTypeId ?? null);
  if (data.showTypeId !== (before?.showTypeId ?? null)) await needGames(data.showTypeId);
  // The game's other crews share the name, place and notes. Each crew can have its own
  // times (Jake, 2026-10-13); a crew that had the same times as this one keeps matching it.
  const { title, sport, venue, outlet, notes, callTime, startsAt, endsAt } = data;
  await db.transaction(async (tx) => {
    await tx.update(events).set(data).where(eq(events.id, eventId));
    const shared = { title, sport, venue, outlet, notes };
    const others = before?.groupId
      ? await tx
          .select()
          .from(events)
          .where(and(eq(events.groupId, before.groupId), ne(events.id, eventId)))
      : [];
    const sameTimes = (e: typeof before) =>
      !!before && e.callTime === before.callTime && e.startsAt === before.startsAt && e.endsAt === before.endsAt;
    if (others.length)
      await tx
        .update(events)
        .set(shared)
        .where(
          inArray(
            events.id,
            others.map((e) => e.id),
          ),
        );
    const following = others.filter(sameTimes).map((e) => e.id);
    if (following.length) await tx.update(events).set({ callTime, startsAt, endsAt }).where(inArray(events.id, following));
    // Shifts that still had their crew's old times follow the new ones.
    const crewIds = [eventId, ...following];
    if (before) {
      await tx
        .update(shifts)
        .set({ startsAt: callTime })
        .where(and(inArray(shifts.eventId, crewIds), eq(shifts.startsAt, before.callTime)));
      await tx
        .update(shifts)
        .set({ endsAt })
        .where(and(inArray(shifts.eventId, crewIds), eq(shifts.endsAt, before.endsAt)));
    }
  });
  const moved = before && (before.callTime !== callTime || before.endsAt !== endsAt);
  await audit("game.updated", `Edited ${title}${moved ? `: now ${formatDay(callTime)} ${formatTime(callTime)} – ${formatTime(endsAt)}` : ""}.`, {
    eventId,
  });
  revalidatePath("/", "layout");
  redirect(`/events/${eventId}`);
}

export async function deleteEvent(form: FormData) {
  const eventId = id.parse(form.get("id"));
  await requireHere(events, eventId);
  const db = await getDb();
  const [event] = await db
    .select({ showTypeId: events.showTypeId, groupId: events.groupId, title: events.title, callTime: events.callTime })
    .from(events)
    .where(eq(events.id, eventId));
  await needGames(event?.showTypeId ?? null);
  // Deleting a game deletes all its crews.
  if (event?.groupId) {
    const crews = await db.select({ showTypeId: events.showTypeId }).from(events).where(eq(events.groupId, event.groupId));
    for (const c of crews) await needGames(c.showTypeId);
    await db.delete(events).where(or(eq(events.groupId, event.groupId), eq(events.id, event.groupId)));
  } else await db.delete(events).where(eq(events.id, eventId));
  if (event) await audit("game.deleted", `Deleted ${event.title}, ${formatDay(event.callTime)}.`, { eventId: event.groupId ?? eventId });
  revalidatePath("/", "layout");
  redirect("/schedule");
}

export async function addShift(form: FormData) {
  const eventId = id.parse(form.get("eventId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(events, eventId);
  await requireHere(positions, positionId);
  const db = await getDb();
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  if (!event) return;
  await needSchedule(event.showTypeId, positionId);
  await db.insert(shifts).values({ eventId, positionId, startsAt: event.callTime, endsAt: event.endsAt });
  await audit("shift.added", `Added a ${await positionName(positionId)} spot to ${event.title}.`, { eventId });
  revalidatePath(`/events/${eventId}`);
}

/**
 * Adds spots for a position on a game from the schedule (Jake, 2026-10-13), for
 * one that was forgotten. They use the position's times on the game if it has
 * spots already, else the game's call and end time.
 */
export async function addPositionShifts(eventId: number, positionId: number, count: number) {
  const event = await getEvent(id.parse(eventId));
  if (!event) return { error: "That game is gone. Refresh the page." };
  await needSchedule(event.showTypeId, id.parse(positionId));
  const n = z.coerce.number().int().min(1).max(30).catch(1).parse(count);
  const base = event.shifts.find((s) => s.positionId === positionId && !s.pickup);
  const startsAt = base?.startsAt ?? event.callTime;
  const endsAt = base?.endsAt ?? event.endsAt;
  const db = await getDb();
  await db.insert(shifts).values(Array.from({ length: n }, () => ({ eventId, positionId, startsAt, endsAt })));
  await audit("shift.added", `Added ${n} ${await positionName(positionId)} ${n === 1 ? "spot" : "spots"} to ${event.title}.`, { eventId });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The crew picker's Delete shift (Jake, 2026-10-13): takes the position off the
 * game, every spot for it. People who could already see their shift are told.
 */
export async function deletePositionShifts(eventId: number, positionId: number) {
  const event = await getEvent(id.parse(eventId));
  if (!event) return;
  await needSchedule(event.showTypeId, id.parse(positionId));
  const gone = event.shifts.filter((s) => s.positionId === positionId);
  if (!gone.length) return;
  const db = await getDb();
  await db.delete(shifts).where(
    inArray(
      shifts.id,
      gone.map((s) => s.id),
    ),
  );
  for (const s of gone)
    if (s.personId && s.publishedAt)
      await notify(s.personId, "changed", {
        subject: "Your schedule changed",
        text: `You're no longer on ${event.title}, ${s.positionName}, ${formatDay(s.startsAt)} ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}. That shift was removed.`,
      });
  const names = gone.flatMap((s) => (s.personName ? [s.personName] : []));
  await audit("position.removed", `Took ${gone[0].positionName} off ${event.title}${names.length ? ` (was ${names.join(", ")})` : ""}.`, { eventId });
  revalidatePath("/", "layout");
}

export async function removeShift(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  await requireHere(shifts, shiftId);
  await needShift(shiftId);
  const db = await getDb();
  const [shift] = await db.delete(shifts).where(eq(shifts.id, shiftId)).returning();
  if (shift)
    await audit("shift.removed", `Removed a ${await positionName(shift.positionId)} spot.`, { eventId: shift.eventId, personId: shift.personId });
  revalidatePath(`/events/${shift?.eventId ?? ""}`);
}

/**
 * Sets who works one position on an event, from the crew picker. People
 * removed from the list free their shift; people added fill open shifts
 * first, then get a new shift if the position is already full.
 */
export async function setPositionCrew(form: FormData) {
  await applyCrew(form);
}

/**
 * The crew picker's Update and Publish buttons: Update puts the picked people
 * on the position; Publish does that and then publishes the position, which
 * notifies them (Jake, 2026-10-13).
 */
export async function saveCrew(_prev: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  const publish = form.get("intent") === "publish";
  // Administrators publish; schedulers what Admin settings › Scheduler Publishing allows (Jake, 2026-10-21).
  const v = await viewer();
  const event = await getEvent(id.parse(form.get("eventId")));
  const mayPublish = !!event && (await publishCheck(v))(event.showTypeId, id.parse(form.get("positionId")));
  if (publish && !mayPublish) return { error: "Only administrators can publish games. Use Update to save the crew." };
  const saved = await applyCrew(form);
  if (!saved) return { error: "That game is gone. Go back and refresh." };
  if (!publish)
    return { ok: mayPublish ? "Updated. Publish when you're ready to notify them." : "Updated. An administrator will publish it and notify them." };
  const r = await publishPosition(saved.eventId, saved.positionId);
  if (!r.shifts) return { ok: "Updated. Everything here was already published." };
  const told = r.people + r.openNotified;
  return { ok: `Published. ${told} ${told === 1 ? "person was" : "people were"} notified.` };
}

// Scheduled people go straight on as confirmed; there's no confirm step (Jake, 2026-10-13).
async function applyCrew(form: FormData) {
  const eventId = id.parse(form.get("eventId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(events, eventId);
  await requireHere(positions, positionId);
  const selected = [...new Set(form.getAll("personIds").map((v) => id.parse(v)))];

  const event = await getEvent(eventId);
  if (!event) return null;
  await needSchedule(event.showTypeId, positionId);
  // Only people the picker would have offered can be put on the position.
  const offered = (await eligibleByPosition(event))[positionId] ?? [];
  // People free within an hour after call time can be added too, called in when they're free (Jake, 2026-10-14).
  const late = new Map(((await lateByPosition(event))[positionId] ?? []).map((p) => [p.id, p.freeAt]));
  // People on another position on this game can be moved here; their other spot opens up (Jake, 2026-10-14).
  const onShow = new Map(((await onShowByPosition(event))[positionId] ?? []).map((p) => [p.id, p]));
  const allowed = new Set([...offered.map((p) => p.id), ...late.keys(), ...onShow.keys()]);
  const wanted = selected.filter((p) => allowed.has(p));

  const db = await getDb();
  const current = event.shifts.filter((s) => s.positionId === positionId);
  // Call and end times from the picker (Jake, 2026-10-13): the position's shifts on the game's
  // times move to them; people given their own times keep those.
  const base = current.find((s) => !s.pickup) ?? current[0];
  const was = { startsAt: base?.startsAt ?? event.callTime, endsAt: base?.endsAt ?? event.endsAt };
  let times = was;
  const hm = /^\d{2}:\d{2}$/;
  const callAt = String(form.get("callAt") ?? "");
  const endAt = String(form.get("endAt") ?? "");
  if (hm.test(callAt) && hm.test(endAt)) {
    const day = dayKey(was.startsAt);
    times = { startsAt: `${day} ${callAt}:00`, endsAt: `${endAt <= callAt ? addDays(day, 1) : day} ${endAt}:00` };
  }
  const timesChanged = times.startsAt !== was.startsAt || times.endsAt !== was.endsAt;
  // People taken off a shift they could already see, to tell once the change is saved.
  const removed: { personId: number; personName: string | null; positionName: string; startsAt: string; endsAt: string; told: boolean }[] = [];
  const addedIds: number[] = [];
  let openChange = 0;

  // Every change to the position is saved together, or none is.
  await db.transaction(async (tx) => {
    if (timesChanged) {
      const moving = current.filter((s) => s.startsAt === was.startsAt && s.endsAt === was.endsAt).map((s) => s.id);
      if (moving.length)
        await tx
          .update(shifts)
          .set({ ...times, seenAt: null, publishedAt: null })
          .where(inArray(shifts.id, moving));
      for (const s of current) if (moving.includes(s.id)) Object.assign(s, times, { publishedAt: null });
    }
    for (const s of current) {
      if (s.personId && !wanted.includes(s.personId)) {
        await tx
          .update(shifts)
          .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
          .where(eq(shifts.id, s.id));
        removed.push({
          personId: s.personId,
          personName: s.personName,
          positionName: s.positionName,
          startsAt: s.startsAt,
          endsAt: s.endsAt,
          told: !!s.publishedAt,
        });
        s.personId = null;
      }
    }
    // People fill the position's unfilled spots, not its open shifts (those stay posted for pickup).
    const open = current.filter((s) => !s.personId && !s.pickup);
    for (const personId of wanted.filter((p) => !current.some((s) => s.personId === p))) {
      addedIds.push(personId);
      const moving = onShow.get(personId);
      if (moving) {
        await tx
          .update(shifts)
          .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
          .where(eq(shifts.id, moving.shiftId));
      }
      const slot = open.shift();
      // Someone coming late gets their own call time, when they're free.
      const freeAt = late.get(personId);
      const lateStart = freeAt && freeAt > (slot?.startsAt ?? times.startsAt) && freeAt < (slot?.endsAt ?? times.endsAt) ? { startsAt: freeAt } : {};
      if (slot) {
        await tx
          .update(shifts)
          .set({ personId, status: "confirmed", seenAt: null, publishedAt: null, ...NOT_RELEASED, ...lateStart })
          .where(eq(shifts.id, slot.id));
      } else {
        await tx.insert(shifts).values({
          eventId,
          positionId,
          personId,
          status: "confirmed",
          startsAt: times.startsAt,
          endsAt: times.endsAt,
          ...lateStart,
        });
      }
    }

    // Open shifts: how many spots stay posted for qualified, available crew to pick up.
    if (form.has("openShifts")) {
      const wantOpen = Math.min(MAX_OPEN_SHIFTS, Math.max(0, Math.floor(Number(form.get("openShifts")) || 0)));
      const posted = current.filter((s) => s.pickup && !s.personId);
      openChange = wantOpen - posted.length;
      if (posted.length > wantOpen) {
        await tx.delete(shifts).where(
          inArray(
            shifts.id,
            posted.slice(wantOpen).map((s) => s.id),
          ),
        );
      } else if (posted.length < wantOpen) {
        await tx.insert(shifts).values(
          Array.from({ length: wantOpen - posted.length }, () => ({
            eventId,
            positionId,
            pickup: true,
            startsAt: times.startsAt,
            endsAt: times.endsAt,
          })),
        );
      }
    }
  });

  // Someone taken off a shift they could already see hears about it right away.
  for (const r of removed.filter((r) => r.told)) {
    await notify(r.personId, "changed", {
      subject: "Your schedule changed",
      text: `You're no longer on ${event.title}, ${r.positionName}, ${formatDay(r.startsAt)} ${formatTime(r.startsAt)} – ${formatTime(r.endsAt)}.`,
    });
  }

  const positionLabel = current[0]?.positionName ?? (await positionName(positionId));
  const nameOf = (pid: number) => offered.find((p) => p.id === pid)?.name ?? `#${pid}`;
  const changes = [
    addedIds.length && `added ${addedIds.map(nameOf).join(", ")}`,
    removed.length && `took off ${removed.map((r) => r.personName ?? `#${r.personId}`).join(", ")}`,
    timesChanged && `times now ${formatTime(times.startsAt)} – ${formatTime(times.endsAt)}`,
    openChange > 0 && `posted ${openChange} more open ${openChange === 1 ? "shift" : "shifts"}`,
    openChange < 0 && `removed ${-openChange} open ${openChange === -1 ? "shift" : "shifts"}`,
  ].filter(Boolean);
  if (changes.length) await audit("crew.saved", `${event.title}, ${positionLabel}: ${changes.join("; ")}.`, { eventId });

  revalidatePath("/", "layout");
  return { eventId, positionId };
}

/** A person's name, for activity entries. */
async function personName(personId: number) {
  const db = await getDb();
  const [row] = await db.select({ firstName: people.firstName, lastName: people.lastName }).from(people).where(eq(people.id, personId));
  return row ? `${row.firstName} ${row.lastName}` : "someone";
}

/** A position's name, for activity entries. */
async function positionName(positionId: number) {
  const db = await getDb();
  const [row] = await db.select({ name: positions.name }).from(positions).where(eq(positions.id, positionId));
  return row?.name ?? "position";
}

/**
 * Coverage: turns a position's empty spots on a game into open shifts crew can
 * pick up themselves. An administrator's also go out right away (publishing
 * the position); a scheduler's wait for an administrator to publish.
 */
export async function postOpenShifts(form: FormData) {
  const eventId = id.parse(form.get("eventId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(events, eventId);
  await requireHere(positions, positionId);
  const event = await getEvent(eventId);
  if (!event) return;
  await needSchedule(event.showTypeId, positionId);
  const db = await getDb();
  const posted = await db
    .update(shifts)
    .set({ pickup: true, publishedAt: null })
    .where(and(eq(shifts.eventId, eventId), eq(shifts.positionId, positionId), isNull(shifts.personId), eq(shifts.pickup, false)))
    .returning({ id: shifts.id });
  if (!posted.length) return;
  const name = event.shifts.find((s) => s.positionId === positionId)?.positionName ?? (await positionName(positionId));
  await audit(
    "coverage.posted",
    `Posted ${posted.length} empty ${name} ${posted.length === 1 ? "spot" : "spots"} on ${event.title} as open shifts.`,
    {
      eventId,
    },
  );
  if (isAdmin(await viewer())) await publishPosition(eventId, positionId);
  revalidatePath("/", "layout");
}

/** Clears a shift's release when a scheduler changes who is on it. */
const NOT_RELEASED = { releasedById: null, releasedAt: null, releaseNote: null, releasedTo: null };

/** The most open shifts one position on a game can have. */
const MAX_OPEN_SHIFTS = 100;

export async function updateShiftTimes(form: FormData) {
  const shiftId = id.parse(form.get("shiftId"));
  await requireHere(shifts, shiftId);
  await needShift(shiftId);
  const startsAt = fromInputValue(z.string().min(1).parse(form.get("startsAt")));
  const endsAt = fromInputValue(z.string().min(1).parse(form.get("endsAt")));
  if (endsAt <= startsAt) return;
  const db = await getDb();
  const [shift] = await db.update(shifts).set({ startsAt, endsAt, seenAt: null, publishedAt: null }).where(eq(shifts.id, shiftId)).returning();
  if (shift)
    await audit(
      "shift.times",
      `Changed a ${await positionName(shift.positionId)} shift to ${formatDay(startsAt)} ${formatTime(startsAt)} – ${formatTime(endsAt)}.`,
      {
        eventId: shift.eventId,
        personId: shift.personId,
      },
    );
  revalidatePath("/", "layout");
}

const personInput = z
  .object({
    firstName: z.string().trim().min(1, "First name is required"),
    lastName: z.string().trim().min(1, "Last name is required"),
    email: z.string().trim().email("Enter a valid email"),
    phone: optional,
    bannerId: optional,
    // Optional (2026-10-19, collect only what's needed): it only feeds the crew birthday calendar.
    birthday: z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Enter a date like 10/19/2004")
      .optional()
      .transform((v) => v || null),
    graduationMonth: z
      .string()
      .regex(/^(\d{4}-\d{2})?$/)
      .optional(),
    joinedOn: z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/)
      .optional()
      .transform((v) => v || undefined),
    type: z.enum(personType.enumValues),
    notes: optional,
  })
  .refine((p) => p.type !== "student" || (p.bannerId && /^\d{9}$/.test(p.bannerId)), {
    message: "Students need a 9-digit Banner ID",
    path: ["bannerId"],
  })
  .refine((p) => !p.bannerId || /^\d{9}$/.test(p.bannerId), { message: "A Banner ID is 9 digits", path: ["bannerId"] })
  .refine((p) => p.type !== "student" || !!p.graduationMonth, {
    message: "Students need an expected graduation date",
    path: ["graduationMonth"],
  })
  // Banner IDs and graduation dates are for students only (Jake, 2026-10-14).
  .transform(({ graduationMonth, ...p }) =>
    p.type === "student" ? { ...p, graduationDate: `${graduationMonth}-01` } : { ...p, bannerId: null, graduationDate: null },
  );

/**
 * The person form's fields with their employee type (Staff › Employee Types): the picked
 * type sets what they work like, so the student checks above follow the department's type.
 */
async function personFields(form: FormData) {
  const raw: Record<string, unknown> = fields(form);
  const db = await getDb();
  const types = await db.select().from(employeeTypes).orderBy(asc(employeeTypes.sortOrder), asc(employeeTypes.id));
  const pickedId = Number(raw.employeeTypeId);
  const picked = types.find((t) => t.id === pickedId) ?? types.find((t) => t.worksLike === raw.type);
  if (picked) raw.type = picked.worksLike;
  return { ...personInput.parse(raw), employeeTypeId: picked?.id ?? null };
}

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

async function savePhoto(personId: number, form: FormData) {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return;
  if (!PHOTO_TYPES.includes(file.type)) throw new Error("Profile pictures must be JPEG, PNG, WebP, or GIF");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("Profile pictures must be under 4 MB");
  const data = new Uint8Array(await file.arrayBuffer());
  const db = await getDb();
  const updatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  await db
    .insert(personPhotos)
    .values({ personId, contentType: file.type, data, updatedAt })
    .onConflictDoUpdate({ target: personPhotos.personId, set: { contentType: file.type, data, updatedAt } });
}

/**
 * Saves the positions a person can work and the show levels (show types) for
 * each: "levels" values like "12:3" from Position assignments, or, from Add
 * person, every picked position on every picked show type.
 */
async function saveQualifications(personId: number, form: FormData, db: Queryable, departmentId: number | null) {
  const positionIds = [...new Set(form.getAll("positionIds").map((v) => id.parse(v)))];
  // Only this department's positions are on the form: the ones they have in another department stay.
  const here =
    departmentId == null
      ? null
      : new Set((await db.select({ id: positions.id }).from(positions).where(eq(positions.departmentId, departmentId))).map((p) => p.id));
  if (here && positionIds.some((p) => !here.has(p))) throw new Error("That position belongs to another department.");
  const levels = form.has("levelsSent")
    ? form
        .getAll("levels")
        .map((v) => String(v).split(":").map(Number))
        .filter(([p, t]) => positionIds.includes(p) && Number.isInteger(t) && t > 0)
    : positionIds.flatMap((p) => form.getAll("showTypeIds").map((t) => [p, id.parse(t)]));
  // Positions they keep keep their pay rate; new ones start at the position's rate.
  const had = await db.select().from(personPositions).where(eq(personPositions.personId, personId));
  const dropped = had.filter((h) => !positionIds.includes(h.positionId) && (!here || here.has(h.positionId))).map((h) => h.positionId);
  if (dropped.length) {
    await db.delete(personPositions).where(and(eq(personPositions.personId, personId), inArray(personPositions.positionId, dropped)));
  }
  const added = positionIds.filter((pid) => !had.some((h) => h.positionId === pid));
  if (added.length) {
    const rates = await db.select().from(positions).where(inArray(positions.id, added));
    const [who] = await db.select({ type: people.type }).from(people).where(eq(people.id, personId));
    await db.insert(personPositions).values(
      added.map((positionId) => {
        const r = rates.find((r) => r.id === positionId);
        if (r?.hourlyOnly)
          return {
            personId,
            positionId,
            hourlyRateCents: startingHourly(r, who?.type),
            vbRateCents: null,
            linearRateCents: null,
            footballRateCents: null,
            wepAvRateCents: null,
            extraRates: null,
          };
        return {
          personId,
          positionId,
          hourlyRateCents: r?.hourlyRateCents ?? null,
          vbRateCents: r?.vbRateCents ?? null,
          linearRateCents: r?.linearRateCents ?? null,
          footballRateCents: r?.footballRateCents ?? null,
          wepAvRateCents: r?.wepAvRateCents ?? null,
          extraRates: r?.extraRates ?? null,
        };
      }),
    );
  }
  await db.delete(personPositionShowTypes).where(eq(personPositionShowTypes.personId, personId));
  if (levels.length) {
    await db
      .insert(personPositionShowTypes)
      .values(levels.map(([positionId, showTypeId]) => ({ personId, positionId, showTypeId })))
      .onConflictDoNothing();
  }
}

export async function createPerson(form: FormData) {
  await requireRole("admin");
  const data = await personFields(form);
  if (!form.getAll("positionIds").length) throw new Error("Pick at least one position.");
  const db = await getDb();
  const departmentId = await currentDepartmentId();
  const person = await db.transaction(async (tx) => {
    await tagTransaction(tx, departmentId); // they join the department this administrator is in
    const [person] = await tx
      .insert(people)
      .values({ ...data, joinedOn: data.joinedOn ?? today() })
      .returning();
    await saveQualifications(person.id, form, tx, departmentId);
    return person;
  });
  await savePhoto(person.id, form);
  await audit("person.added", `Added ${person.firstName} ${person.lastName} to staff.`, { personId: person.id });
  revalidatePath("/staff");
  redirect(`/staff/${person.id}`);
}

export async function updatePerson(form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const data = await personFields(form);
  const db = await getDb();
  const departmentId = await currentDepartmentId();
  await db.transaction(async (tx) => {
    await tx.update(people).set(data).where(eq(people.id, personId));
    if (form.has("qualifications")) await saveQualifications(personId, form, tx, departmentId);
  });
  await savePhoto(personId, form);
  await audit("person.edited", `Edited ${data.firstName} ${data.lastName}'s details.`, { personId });
  revalidatePath("/", "layout");
  redirect(`/staff/${personId}`);
}

/**
 * The profile's position assignments: the show types someone is approved for,
 * the positions they can work, and their digital, VB, linear and football
 * rates for each position.
 */
export async function savePositionAssignments(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const positionIds = form.getAll("positionIds").map((v) => id.parse(v));
  const rates = new Map<number, RateColumns>();
  for (const pid of positionIds) {
    const r = formRates(form, `-${pid}`);
    if (!r) return { error: "Pay rates have to be dollar amounts, like 12.50." };
    rates.set(pid, r);
  }
  const db = await getDb();
  await requirePeopleHere(personId);
  const departmentId = await currentDepartmentId();
  await db.transaction(async (tx) => {
    await saveQualifications(personId, form, tx, departmentId);
    for (const [positionId, r] of rates) {
      await tx
        .update(personPositions)
        .set(r)
        .where(and(eq(personPositions.personId, personId), eq(personPositions.positionId, positionId)));
    }
  });
  await audit("person.positions", `Changed ${await personName(personId)}'s positions and pay rates (${positionIds.length} positions).`, { personId });
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

type RateColumns = {
  hourlyRateCents: number | null;
  vbRateCents: number | null;
  linearRateCents: number | null;
  footballRateCents: number | null;
  wepAvRateCents: number | null;
  extraRates: Record<string, number> | null;
};

/** A position's rates from their boxes (see rateField, plus a suffix); undefined if one isn't a dollar amount. */
function formRates(form: FormData, suffix = "", at?: number): RateColumns | undefined {
  const read = (k: RateKind) => {
    const key = rateField(k) + suffix;
    return parseRate(String((at == null ? form.get(key) : form.getAll(key)[at]) ?? ""));
  };
  const [hourly, vb, linear, football, wepav] = BUILT_IN_RATES.map(read);
  if ([hourly, vb, linear, football, wepav].includes(undefined)) return undefined;
  // The department's own rate types (Payroll › Show Type Rates).
  const extra: Record<string, number> = {};
  for (const k of rateKinds().filter((k) => !isBuiltInRate(k))) {
    const cents = read(k);
    if (cents === undefined) return undefined;
    if (cents != null) extra[k] = cents;
  }
  return {
    hourlyRateCents: hourly!,
    vbRateCents: vb!,
    linearRateCents: linear!,
    footballRateCents: football!,
    wepAvRateCents: wepav!,
    extraRates: Object.keys(extra).length ? extra : null,
  };
}

/** An hourly-only position's student ("rate") and TES ("tes") hourly rates; undefined if one isn't a dollar amount. */
function formHourlyOnly(form: FormData): (RateColumns & { tesRateCents: number | null }) | undefined {
  const student = parseRate(String(form.get("rate") ?? ""));
  const tes = parseRate(String(form.get("tes") ?? ""));
  if (student === undefined || tes === undefined) return undefined;
  return {
    hourlyRateCents: student,
    tesRateCents: tes,
    vbRateCents: null,
    linearRateCents: null,
    footballRateCents: null,
    wepAvRateCents: null,
    extraRates: null,
  };
}

/** Gives everyone approved for an hourly-only position its student or TES rate, by their type. */
async function applyHourlyOnly(db: Queryable, positionId: number, rates: { hourlyRateCents: number | null; tesRateCents?: number | null }) {
  const tes = db.select({ id: people.id }).from(people).where(eq(people.type, "tes"));
  const clear = { vbRateCents: null, linearRateCents: null, footballRateCents: null, wepAvRateCents: null, extraRates: null };
  const a = await db
    .update(personPositions)
    .set({ hourlyRateCents: rates.tesRateCents ?? rates.hourlyRateCents, ...clear })
    .where(and(eq(personPositions.positionId, positionId), inArray(personPositions.personId, tes)))
    .returning();
  const b = await db
    .update(personPositions)
    .set({ hourlyRateCents: rates.hourlyRateCents, ...clear })
    .where(and(eq(personPositions.positionId, positionId), notInArray(personPositions.personId, tes)))
    .returning();
  return a.length + b.length;
}

const JOINS_PER_DAY = 25;

/** Staff › New hire link › Get a New Link: the old link stops working. */
export async function resetJoinLink() {
  await requireRole("admin");
  await newJoinCode();
  await audit("join.link_reset", "Made a new sign-up link for new hires; the old one stopped working.");
  revalidatePath("/staff");
}

/**
 * A new hire creating their own profile from the sign-up link. The profile
 * waits for a scheduler to approve it and set positions and show types.
 */
export async function submitProfile(form: FormData) {
  // Only someone sent the current link can sign up, and at most JOINS_PER_DAY a day (2026-10-22), so bots can't flood Waiting for approval.
  const code = String(form.get("code") ?? "");
  const current = await joinCode();
  if (code.length !== current.length || !timingSafeEqual(Buffer.from(code), Buffer.from(current)))
    throw new Error("This sign-up link is out of date. Ask your scheduler for the new one.");
  if (!(await allowFromAddress("join", 5, 3600))) throw new Error("Too many sign-ups from here. Try again in an hour.");
  const db = await getDb();
  const waiting = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.approved, false), eq(people.joinedOn, today())))
    .limit(JOINS_PER_DAY);
  if (waiting.length >= JOINS_PER_DAY) throw new Error("Too many sign-ups today. Try again tomorrow, or ask your scheduler to add you.");
  const data = await personFields(form);
  // On the join link every field is required, the picture and phone number too (Jake, 2026-10-14).
  if ((data.phone ?? "").replace(/\D/g, "").length < 10) throw new Error("Enter your phone number");
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) throw new Error("Add a profile picture");
  const [person] = await db
    .insert(people)
    .values({ ...data, joinedOn: today(), notes: null, approved: false })
    .returning();
  await savePhoto(person.id, form);
  revalidatePath("/staff");
  redirect("/join/thanks");
}

export async function approvePerson(form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const db = await getDb();
  await db.update(people).set({ approved: true }).where(eq(people.id, personId));
  await audit("person.approved", `Approved ${await personName(personId)}'s sign-up.`, { personId });
  revalidatePath("/", "layout");
  redirect(`/staff/${personId}`);
}

/** Approve all on Staff › Waiting for approval: approves everyone listed there. */
export async function approvePeople(form: FormData) {
  await requireRole("admin");
  const ids = [...new Set(form.getAll("ids").map((v) => id.parse(v)))];
  if (!ids.length) return;
  const db = await getDb();
  const approved = await db
    .update(people)
    .set({ approved: true })
    .where(and(inArray(people.id, ids), eq(people.approved, false)))
    .returning({ firstName: people.firstName, lastName: people.lastName });
  if (approved.length) await audit("person.approved", `Approved ${approved.map((p) => `${p.firstName} ${p.lastName}`).join(", ")}.`);
  revalidatePath("/", "layout");
}

/**
 * Staff › Bulk edit (admins): adds the checked people to the picked positions,
 * each on its own picked show types (Jake, 2026-10-14: someone can be linear
 * ready for A2 but not A1), or takes them off. Form values: positionIds, and
 * levels as "positionId:showTypeId". New positions start at the position's
 * rates, as on Add person. Taking off a position with no show types picked
 * removes the position.
 */
export async function bulkAssign(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const ids = (key: string) => [...new Set(form.getAll(key).map((v) => id.parse(v)))];
  const personIds = ids("personIds");
  const positionIds = ids("positionIds");
  const remove = form.get("mode") === "remove";
  if (!personIds.length) return { error: "Check at least one person first." };
  if (!positionIds.length) return { error: "Pick at least one position." };
  const picks = form
    .getAll("levels")
    .map((v) => String(v).split(":").map(Number))
    .filter(([p, t]) => positionIds.includes(p) && Number.isInteger(t) && t > 0);
  const showTypeIds = [...new Set(picks.map(([, t]) => t))];
  await requirePeopleHere(...personIds);
  await requireHere(positions, ...positionIds);
  await requireHere(showTypes, ...showTypeIds);
  const db = await getDb();
  const [picked, who, uses] = await Promise.all([
    db.select().from(positions).where(inArray(positions.id, positionIds)),
    db.select({ id: people.id, type: people.type }).from(people).where(inArray(people.id, personIds)),
    showTypeIds.length ? db.select().from(showTypePositions).where(inArray(showTypePositions.showTypeId, showTypeIds)) : [],
  ]);
  if (!picked.length) return { error: "Those positions no longer exist." };
  const n = who.length;
  const many = `${n} ${n === 1 ? "person" : "people"}`;
  const names = picked.length === 1 ? picked[0].name : `${picked.length} positions`;
  // A position's picked show types, kept to ones that use it (or have no positions set).
  const setUp = new Set(uses.map((u) => u.showTypeId));
  const showsFor = (positionId: number) =>
    picks
      .filter(([p, t]) => p === positionId && (!setUp.has(t) || uses.some((u) => u.showTypeId === t && u.positionId === positionId)))
      .map(([, t]) => t);

  if (remove) {
    const mine = inArray(personPositionShowTypes.personId, personIds);
    await db.transaction(async (tx) => {
      for (const position of picked) {
        const shows = showsFor(position.id);
        const levels = and(mine, eq(personPositionShowTypes.positionId, position.id));
        if (shows.length) {
          await tx.delete(personPositionShowTypes).where(and(levels, inArray(personPositionShowTypes.showTypeId, shows)));
        } else {
          await tx.delete(personPositionShowTypes).where(levels);
          await tx.delete(personPositions).where(and(inArray(personPositions.personId, personIds), eq(personPositions.positionId, position.id)));
        }
      }
    });
    await audit("person.bulk", `Bulk Edit: took ${names} off ${many}${showTypeIds.length ? " for some show types" : ""}.`);
    revalidatePath("/", "layout");
    return { ok: `Updated ${many}.` };
  }

  const missing = picked.filter((p) => !p.hourlyOnly && !showsFor(p.id).length);
  if (missing.length) return { error: `Check a show type for ${missing.map((p) => p.name).join(", ")}.` };

  // People who already have a position keep their own pay rates.
  const levels = who.flatMap((p) =>
    picked.filter((x) => !x.hourlyOnly).flatMap((x) => showsFor(x.id).map((showTypeId) => ({ personId: p.id, positionId: x.id, showTypeId }))),
  );
  await db.transaction(async (tx) => {
    await tx
      .insert(personPositions)
      .values(
        who.flatMap((p) =>
          picked.map((position) =>
            position.hourlyOnly
              ? { personId: p.id, positionId: position.id, hourlyRateCents: startingHourly(position, p.type) }
              : {
                  personId: p.id,
                  positionId: position.id,
                  hourlyRateCents: position.hourlyRateCents,
                  vbRateCents: position.vbRateCents,
                  linearRateCents: position.linearRateCents,
                  footballRateCents: position.footballRateCents,
                  wepAvRateCents: position.wepAvRateCents,
                  extraRates: position.extraRates,
                },
          ),
        ),
      )
      .onConflictDoNothing();
    if (levels.length) await tx.insert(personPositionShowTypes).values(levels).onConflictDoNothing();
  });
  await audit("person.bulk", `Bulk Edit: added ${names} to ${many}.`);
  revalidatePath("/", "layout");
  return { ok: `Added ${names} to ${many}.` };
}

export async function rejectPerson(form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const db = await getDb();
  const [gone] = await db
    .delete(people)
    .where(and(eq(people.id, personId), eq(people.approved, false)))
    .returning({ firstName: people.firstName, lastName: people.lastName });
  if (gone) await audit("person.rejected", `Turned down ${gone.firstName} ${gone.lastName}'s sign-up.`);
  revalidatePath("/staff");
  redirect("/staff");
}

/**
 * Permanently deletes someone who was made inactive, with their profile,
 * availability, leave and clock-ins. Their past shifts stay on the games as
 * open spots. Only for inactive people, so it takes two steps.
 */
export async function deletePerson(form: FormData) {
  const me = await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  if (personId === me.id) return;
  const db = await getDb();
  const [person] = await db
    .select({ active: people.active, firstName: people.firstName, lastName: people.lastName })
    .from(people)
    .where(eq(people.id, personId));
  if (!person || person.active) return;
  // Kept for reports (Jake, 2026-10-15): they leave the Staff lists, and shifts still to come become open spots.
  const now = nowLocal();
  await db.transaction(async (tx) => {
    await tx.update(people).set({ removedAt: now }).where(eq(people.id, personId));
    await tx
      .update(shifts)
      .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
      .where(and(eq(shifts.personId, personId), gt(shifts.startsAt, now)));
  });
  await audit("person.deleted", `Deleted ${person.firstName} ${person.lastName} from staff (kept in reports).`);
  revalidatePath("/", "layout");
  if (form.get("from") === "profile") redirect("/staff?list=inactive");
}

/**
 * Delete All on Staff › Inactive (Jake, 2026-10-29): deletes everyone listed there at once, the same
 * way as one at a time. Only inactive people, never the administrator doing it.
 */
export async function deletePeople(form: FormData) {
  const me = await requireRole("admin");
  const ids = [...new Set(form.getAll("ids").map((v) => id.parse(v)))].filter((x) => x !== me.id);
  if (!ids.length) return;
  const db = await getDb();
  const now = nowLocal();
  const gone = await db.transaction(async (tx) => {
    const rows = await tx
      .update(people)
      .set({ removedAt: now })
      .where(and(inArray(people.id, ids), eq(people.active, false), isNull(people.removedAt)))
      .returning({ id: people.id, firstName: people.firstName, lastName: people.lastName });
    if (rows.length)
      await tx
        .update(shifts)
        .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
        .where(
          and(
            inArray(
              shifts.personId,
              rows.map((r) => r.id),
            ),
            gt(shifts.startsAt, now),
          ),
        );
    return rows;
  });
  if (gone.length)
    await audit(
      "person.deleted",
      `Deleted ${gone.length} inactive ${gone.length === 1 ? "person" : "people"} from staff (kept in reports): ${gone.map((p) => `${p.firstName} ${p.lastName}`).join(", ")}.`,
    );
  revalidatePath("/", "layout");
}

/**
 * Admin settings › Your Data › Clear Staff (Jake, 2026-10-29): before real sign-ups, deletes everyone
 * but the administrator doing it, the same way as Delete on Staff. Typing DELETE confirms it.
 */
export async function clearStaff(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const me = await requireRole("admin");
  if (String(form.get("confirm") ?? "").trim() !== "DELETE") return { error: "Type DELETE to confirm." };
  const db = await getDb();
  const now = nowLocal();
  const gone = await db.transaction(async (tx) => {
    const rows = await tx
      .update(people)
      .set({ active: false, removedAt: now })
      .where(and(ne(people.id, me.id), isNull(people.removedAt)))
      .returning({ id: people.id });
    if (rows.length)
      await tx
        .update(shifts)
        .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
        .where(
          and(
            inArray(
              shifts.personId,
              rows.map((r) => r.id),
            ),
            gt(shifts.startsAt, now),
          ),
        );
    return rows;
  });
  await audit("person.deleted", `Cleared staff: deleted ${gone.length} ${gone.length === 1 ? "person" : "people"}, everyone but ${me.name}.`);
  revalidatePath("/", "layout");
  return { ok: `Deleted ${gone.length} ${gone.length === 1 ? "person" : "people"}. You're the only one left on Staff.` };
}

export async function setPersonActive(form: FormData) {
  const me = await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const active = form.get("active") === "true";
  // Administrators can't lock themselves out.
  if (!active && personId === me.id) return;
  const db = await getDb();
  await db
    .update(people)
    .set(active ? { active, removedAt: null } : { active })
    .where(eq(people.id, personId));
  await audit(active ? "person.enabled" : "person.disabled", `${active ? "Enabled" : "Disabled"} ${await personName(personId)}'s account.`, {
    personId,
  });
  revalidatePath("/", "layout");
}

/**
 * Gives someone a new My schedule link (and calendar feed), for when the old
 * one was shared or forwarded. The old link stops working right away.
 */
export async function resetScheduleLink(form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const db = await getDb();
  const [person] = await db
    .update(people)
    .set({ scheduleToken: randomBytes(16).toString("hex") })
    .where(eq(people.id, personId))
    .returning({ firstName: people.firstName, lastName: people.lastName });
  if (person) await audit("person.link_reset", `Reset ${person.firstName} ${person.lastName}'s My schedule link.`, { personId });
  revalidatePath(`/staff/${personId}`);
}

export async function addUnavailable(form: FormData) {
  await requireRole("scheduler");
  const personId = id.parse(form.get("personId"));
  const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .parse(form.get("day"));
  const reason = optional.parse(form.get("reason") ?? "");
  const db = await getDb();
  await db.insert(unavailability).values({ personId, day, reason }).onConflictDoNothing();
  revalidatePath(`/staff/${personId}`);
}

export async function removeUnavailable(form: FormData) {
  await requireRole("scheduler");
  const rowId = id.parse(form.get("id"));
  const db = await getDb();
  const [row] = await db.delete(unavailability).where(eq(unavailability.id, rowId)).returning();
  revalidatePath(`/staff/${row?.personId ?? ""}`);
}

export async function createPosition(form: FormData) {
  await requireRole("admin");
  const name = z.string().trim().min(1).parse(form.get("name"));
  const db = await getDb();
  await db
    .insert(positions)
    .values({ name, sortOrder: 100, someGames: /observ/i.test(name), departmentId: await departmentForNew() })
    .onConflictDoNothing();
  revalidatePath("/setup");
}

/** Sets the positions (and how many of each) a show type normally needs. */
export async function setShowTypePositions(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  await requireHere(showTypes, showTypeId);
  const rows = [...form.entries()]
    .filter(([k]) => k.startsWith("count-"))
    .map(([k, v]) => ({ positionId: id.parse(k.slice(6)), count: z.coerce.number().int().min(0).max(30).catch(0).parse(v) }))
    .filter((r) => r.count > 0);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(showTypePositions).where(eq(showTypePositions.showTypeId, showTypeId));
    if (rows.length) await tx.insert(showTypePositions).values(rows.map((r) => ({ ...r, showTypeId })));
  });
  revalidatePath("/", "layout");
}

export async function createShowType(form: FormData) {
  await requireRole("admin");
  const name = z.string().trim().min(1).parse(form.get("name"));
  const color = parseShowColor(form.get("color"));
  const db = await getDb();
  const departmentId = await departmentForNew();
  const existing = await db.select().from(showTypes).where(eq(showTypes.departmentId, departmentId));
  await db
    .insert(showTypes)
    .values({ name, color, sortOrder: existing.length, isTraining: /train/i.test(name), departmentId })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/**
 * Adds a position to a show type by name. A name the department hasn't used
 * before becomes a new position.
 */
export async function addShowTypePosition(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  await requireHere(showTypes, showTypeId);
  const name = z.string().trim().min(1).max(60).parse(form.get("name"));
  const count = z.coerce
    .number()
    .int()
    .min(1)
    .max(30)
    .optional()
    .catch(undefined)
    .parse(form.get("count") || undefined);
  const db = await getDb();
  const departmentId = await departmentForNew();
  const all = await db.select().from(positions).where(eq(positions.departmentId, departmentId));
  let position = all.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!position)
    [position] = await db
      .insert(positions)
      .values({ name, sortOrder: 100, someGames: /observ/i.test(name), departmentId })
      .returning();
  await db
    .insert(showTypePositions)
    .values({ showTypeId, positionId: position.id, count: count ?? defaultCount(position) })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/** How many of a position a show type's new games start with. */
export async function setShowTypePositionCount(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  const count = z.coerce.number().int().min(1).max(30).catch(1).parse(form.get("count"));
  const db = await getDb();
  await db
    .update(showTypePositions)
    .set({ count })
    .where(and(eq(showTypePositions.showTypeId, showTypeId), eq(showTypePositions.positionId, positionId)));
  revalidatePath("/", "layout");
}

/**
 * Takes a position out of a show type. Games already on the schedule keep
 * their shifts. A position no show type uses any more, and no shift has ever
 * used, is deleted outright.
 */
export async function removeShowTypePosition(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("showTypeId"));
  const positionId = id.parse(form.get("positionId"));
  await requireHere(showTypes, showTypeId);
  await requireHere(positions, positionId);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(showTypePositions).where(and(eq(showTypePositions.showTypeId, showTypeId), eq(showTypePositions.positionId, positionId)));
    const [elsewhere] = await tx.select().from(showTypePositions).where(eq(showTypePositions.positionId, positionId)).limit(1);
    const [used] = await tx.select({ id: shifts.id }).from(shifts).where(eq(shifts.positionId, positionId)).limit(1);
    if (!elsewhere && !used) await tx.delete(positions).where(eq(positions.id, positionId));
  });
  revalidatePath("/", "layout");
}

/**
 * The Add show type pop-up: a name, a color, and the positions it needs
 * (checked existing ones with how many of each, plus any new position names).
 */
export async function addShowType(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the show type a name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const color = parseShowColor(form.get("color"));
  const count = (key: string) => z.coerce.number().int().min(1).max(30).catch(1).parse(form.get(key));
  const picked = form
    .getAll("positionIds")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((positionId) => ({ positionId, count: count(`count-${positionId}`) }));
  const newNames = [
    ...new Set(
      form
        .getAll("newPositions")
        .map((v) => String(v).trim())
        .filter((v) => v && v.length <= 60),
    ),
  ];

  const db = await getDb();
  const departmentId = await departmentForNew();
  const existing = await db.select().from(showTypes).where(eq(showTypes.departmentId, departmentId));
  if (existing.some((t) => t.name.toLowerCase() === name.toLowerCase())) return { error: `There's already a show type called ${name}.` };
  await db.transaction(async (tx) => {
    // A name with "train" in it starts as a training; the Training checkbox changes it (Jake, 2026-11-01).
    const [type] = await tx
      .insert(showTypes)
      .values({ name, color, sortOrder: existing.length, isTraining: /train/i.test(name), departmentId })
      .returning();
    const all = await tx.select().from(positions).where(eq(positions.departmentId, departmentId));
    for (const n of newNames) {
      let position = all.find((p) => p.name.toLowerCase() === n.toLowerCase());
      if (!position)
        [position] = await tx
          .insert(positions)
          .values({ name: n, sortOrder: 100, someGames: /observ/i.test(n), departmentId })
          .returning();
      if (!picked.some((p) => p.positionId === position.id)) picked.push({ positionId: position.id, count: defaultCount(position) });
    }
    if (picked.length)
      await tx
        .insert(showTypePositions)
        .values(picked.map((p) => ({ ...p, showTypeId: type.id })))
        .onConflictDoNothing();
  });
  revalidatePath("/", "layout");
  return { ok: `${name} added with ${picked.length} ${picked.length === 1 ? "position" : "positions"}.` };
}

/** The show types checked on Add position or a position's Edit, each with how many a game needs. */
function pickedShowTypes(form: FormData) {
  const count = (key: string) => z.coerce.number().int().min(1).max(30).catch(1).parse(form.get(key));
  return [...new Set(form.getAll("showTypeIds").map((v) => Number(v)))]
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((showTypeId) => ({ showTypeId, count: count(`count-${showTypeId}`) }));
}

/**
 * The Add position pop-up: one or more positions, each with a name and
 * optional digital, VB, linear and football rates, and the show types that use them (with how many a
 * game needs). Saves all of them or none.
 */
export async function addPosition(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const rows = form
    .getAll("name")
    .map((v, i) => ({ name: String(v).trim(), i }))
    .filter((r) => r.name || rateKinds().some((k) => String(form.getAll(rateField(k))[r.i] ?? "").trim()));
  if (!rows.length) return { error: "Give the position a name." };
  const db = await getDb();
  const departmentId = await departmentForNew();
  const taken = new Set(
    (await db.select({ name: positions.name }).from(positions).where(eq(positions.departmentId, departmentId))).map((p) => p.name.toLowerCase()),
  );
  const values: ({ name: string; sortOrder: number; someGames: boolean; departmentId: number } & RateColumns)[] = [];
  for (const [n, r] of rows.entries()) {
    const which = rows.length > 1 ? ` (row ${n + 1})` : "";
    if (!r.name) return { error: `Give every position a name${which}.` };
    if (r.name.length > 60) return { error: `Keep names under 60 characters${which}.` };
    const rates = formRates(form, "", r.i);
    if (!rates) return { error: `Enter the rates for ${r.name} as dollar amounts, like 12.50, or leave them blank.` };
    if (taken.has(r.name.toLowerCase())) return { error: `There's already a position called ${r.name}.` };
    taken.add(r.name.toLowerCase());
    values.push({ name: r.name, sortOrder: 100, someGames: /observ/i.test(r.name), departmentId, ...rates });
  }
  const picked = pickedShowTypes(form);

  const added = await db.transaction(async (tx) => {
    const added = await tx.insert(positions).values(values).returning();
    if (picked.length)
      await tx
        .insert(showTypePositions)
        .values(added.flatMap((p) => picked.map((t) => ({ ...t, positionId: p.id }))))
        .onConflictDoNothing();
    return added;
  });
  revalidatePath("/", "layout");
  const what = added.length === 1 ? added[0].name : `${added.length} positions`;
  return { ok: `${what} added${picked.length ? ` to ${picked.length} ${picked.length === 1 ? "show type" : "show types"}` : ""}.` };
}

/**
 * The Edit form on Staff › Positions: a position's name, the show types that use it, and its digital, VB,
 * linear and football rates. With "applyToStaff", everyone already approved for it gets them too.
 */
export async function editPosition(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requireRole("admin");
  const positionId = id.parse(form.get("id"));
  await requireHere(positions, positionId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give the position a name." };
  if (name.length > 60) return { error: "Keep the name under 60 characters." };
  const hourlyOnly = form.get("hourlyOnly") === "on";
  const rates = hourlyOnly ? formHourlyOnly(form) : formRates(form);
  if (!rates) return { error: "Enter the rates as dollar amounts, like 12.50, or leave them blank." };
  const sizeRaw = String(form.get("defaultCount") ?? "").trim();
  const defaultCrew = sizeRaw ? Number(sizeRaw) : 1;
  if (!Number.isInteger(defaultCrew) || defaultCrew < 1 || defaultCrew > 30) return { error: "Default crew size is a whole number from 1 to 30." };
  const db = await getDb();
  const all = await db
    .select()
    .from(positions)
    .where(await inDepartment(positions.departmentId));
  if (all.some((p) => p.id !== positionId && p.name.toLowerCase() === name.toLowerCase()))
    return { error: `There's already a position called ${name}.` };
  await db.transaction(async (tx) => {
    await tx
      .update(positions)
      .set({ name, hourlyOnly, tesRateCents: null, defaultCount: defaultCrew, someGames: form.get("someGames") === "on", ...rates })
      .where(eq(positions.id, positionId));
    // The show types that use it, from the same Edit (Jake, 2026-10-14). Games already scheduled keep their spots.
    if (form.get("showTypesSent")) {
      const picked = pickedShowTypes(form);
      const pickedIds = picked.map((t) => t.showTypeId);
      await tx
        .delete(showTypePositions)
        .where(and(eq(showTypePositions.positionId, positionId), pickedIds.length ? notInArray(showTypePositions.showTypeId, pickedIds) : undefined));
      for (const t of picked)
        await tx
          .insert(showTypePositions)
          .values({ ...t, positionId })
          .onConflictDoUpdate({ target: [showTypePositions.showTypeId, showTypePositions.positionId], set: { count: t.count } });
    }
    if (form.get("applyToStaff") === "on") {
      if (hourlyOnly) await applyHourlyOnly(tx, positionId, rates);
      else await tx.update(personPositions).set(rates).where(eq(personPositions.positionId, positionId));
    }
  });
  await audit("rates.changed", `Edited position ${name}${form.get("applyToStaff") === "on" ? ", and gave its rates to staff in it" : ""}.`);
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Deletes a position no shift has used; its show type links and staff approvals go with it. */
export async function deletePosition(form: FormData) {
  await requireRole("admin");
  const positionId = id.parse(form.get("id"));
  await requireHere(positions, positionId);
  const db = await getDb();
  const [used] = await db.select({ id: shifts.id }).from(shifts).where(eq(shifts.positionId, positionId)).limit(1);
  if (used) return;
  await db.delete(positions).where(eq(positions.id, positionId));
  revalidatePath("/", "layout");
}

/** Renaming a show type from Staff › Show types. Its games, positions and staff keep it. */
export async function renameShowType(_prev: { error?: string; ok?: string } | null, form: FormData): Promise<{ error?: string; ok?: string }> {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give it a name." };
  if (name.length > 60) return { error: "Keep it under 60 characters." };
  const db = await getDb();
  const all = await db
    .select({ id: showTypes.id, name: showTypes.name })
    .from(showTypes)
    .where(await inDepartment(showTypes.departmentId));
  if (all.some((t) => t.id !== showTypeId && t.name.toLowerCase() === name.toLowerCase()))
    return { error: `There's already a show type called ${name}.` };
  await db.update(showTypes).set({ name }).where(eq(showTypes.id, showTypeId));
  revalidatePath("/", "layout");
  return { ok: "Renamed." };
}

/** Staff › Show Types: a show type's color, a preset or any color picked (Jake, 2026-10-21). */
export async function setShowTypeColor(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const color = parseShowColor(form.get("color"));
  const db = await getDb();
  await db.update(showTypes).set({ color }).where(eq(showTypes.id, showTypeId));
  forgetTimePrefs();
  revalidatePath("/", "layout");
}

/**
 * Gives a show type its own Units and Adjusted Unit columns in Payroll › Pay Period, kept out of the
 * total (Jake, 2026-10-19: Auburn's WEP-AV), or puts it back with the rest.
 */
export async function setShowTypeOwnUnits(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const ownUnits = form.get("ownUnits") === "1";
  const db = await getDb();
  const [t] = await db.update(showTypes).set({ ownUnits }).where(eq(showTypes.id, showTypeId)).returning({ name: showTypes.name });
  if (t) await audit("showtype.units", `${t.name}: ${ownUnits ? "its own units in Pay Period" : "counted with the rest in Pay Period"}.`);
  revalidatePath("/", "layout");
}

/** The Training checkbox on a show type (Jake, 2026-11-01), in place of going by "train" in its name. */
export async function setShowTypeTraining(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const isTraining = form.get("isTraining") === "1";
  const db = await getDb();
  const [t] = await db.update(showTypes).set({ isTraining }).where(eq(showTypes.id, showTypeId)).returning({ name: showTypes.name });
  if (t) await audit("showtype.training", `${t.name}: ${isTraining ? "a training" : "not a training"}.`);
  revalidatePath("/", "layout");
}

/** Deleting a show type keeps its events; they just lose the label. */
export async function deleteShowType(form: FormData) {
  await requireRole("admin");
  const showTypeId = id.parse(form.get("id"));
  await requireHere(showTypes, showTypeId);
  const db = await getDb();
  await db.delete(showTypes).where(eq(showTypes.id, showTypeId));
  revalidatePath("/", "layout");
}

/** Shows, hides, or moves one dashboard panel for this browser. */
export async function updateDashboard(form: FormData) {
  await requireRole("scheduler");
  const [op, widget] = String(form.get("op") ?? "").split(":") as [string, WidgetId];
  const store = await cookies();
  const prefs = parsePrefs(store.get(PREFS_COOKIE)?.value, (await dashboardDepartment()).start);
  // Back to the department's starting layout.
  if (op === "reset") {
    store.delete(PREFS_COOKIE);
    revalidatePath("/");
    return;
  }
  // An administrator makes their layout everyone's starting layout (Jake, 2026-11-01).
  if (op === "everyone") {
    await requireRole("admin");
    await saveDashboardStart(prefs);
    await audit("settings.dashboard", "Made their Dashboard layout the starting layout for everyone.");
    revalidatePath("/");
    return;
  }
  const i = prefs.order.indexOf(widget);
  if (i === -1) return;

  if (op === "toggle") {
    prefs.hidden = prefs.hidden.includes(widget) ? prefs.hidden.filter((w) => w !== widget) : [...prefs.hidden, widget];
  } else if (op === "up" && i > 0) {
    [prefs.order[i - 1], prefs.order[i]] = [prefs.order[i], prefs.order[i - 1]];
  } else if (op === "down" && i < prefs.order.length - 1) {
    [prefs.order[i + 1], prefs.order[i]] = [prefs.order[i], prefs.order[i + 1]];
  }
  store.set(PREFS_COOKIE, JSON.stringify(prefs), { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/");
}

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** Adds a shared document for the whole department. */
export async function uploadDocument(form: FormData) {
  await requireRole("admin");
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to upload");
  if (file.size > MAX_DOCUMENT_BYTES) throw new Error("Files must be under 10 MB");
  const title =
    z
      .string()
      .trim()
      .parse(form.get("title") ?? "") || file.name.replace(/\.[^.]+$/, "");
  const db = await getDb();
  await db.insert(documents).values({
    title,
    fileName: file.name,
    contentType: file.type || "application/octet-stream",
    size: file.size,
    data: new Uint8Array(await file.arrayBuffer()),
    uploadedAt: nowLocal(),
    departmentId: await departmentForNew(),
  });
  revalidatePath("/");
}

export async function deleteDocument(form: FormData) {
  await requireRole("admin");
  const docId = id.parse(form.get("id"));
  await requireHere(documents, docId);
  const db = await getDb();
  await db.delete(documents).where(eq(documents.id, docId));
  revalidatePath("/");
}

// Time clock

/** Clocks a person in (linking the shift they are working) or, if they are on the clock, out. */
async function togglePunch(personId: number, source: "self" | "scheduler") {
  const db = await getDb();
  const at = nowLocal();
  const open = await openPunch(personId);
  if (open) {
    await db
      .update(timePunches)
      .set({ clockOut: at, ...(open.breakStartedAt ? endBreakAt(open, at) : {}) })
      .where(eq(timePunches.id, open.id));
  } else {
    try {
      // Clocked time with a shift takes the shift's department (migration 0056); without one, the person's.
      const shiftId = await shiftToClockInto(personId, at);
      await db.insert(timePunches).values({ personId, shiftId, clockIn: at, source, departmentId: await homeDepartment(personId) });
    } catch (error) {
      // Someone else clocked them in a moment ago; they stay clocked in once.
      if (!isUniqueViolation(error)) throw error;
    }
  }
  if (source === "scheduler")
    await audit(open ? "punch.out" : "punch.in", `Clocked ${await personName(personId)} ${open ? "out" : "in"} by hand.`, { personId });
  revalidatePath("/time-clock", "layout");
}

/** Whose clock it is: the crew member's My schedule link, or whoever is signed in. */
async function clockPerson(form: FormData) {
  const token = String(form.get("token") ?? "");
  const person = token ? await personByScheduleToken(token) : await currentPerson();
  return person?.active && person.approved ? person : null;
}

type ClockResult = { error?: string; ok?: string } | null;

/**
 * Crew clocking themselves in from the dashboard or My schedule: only from
 * the minutes Admin settings allows before a shift starts, for a position they're approved for.
 */
export async function clockIn(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then clock in." };
  if (!features().clockIn) return { error: "Your department doesn't use the time clock." };
  const positionId = id.safeParse(form.get("positionId")).data;
  if (!positionId) return { error: "Pick the position you're working." };
  const now = nowLocal();
  const state = await clockState(person.id, now);
  if (state.open) return { error: "You're already clocked in." };
  // Office Hours and training: schedulers clock in any time, with no shift.
  if (form.get("anytime") === "1") {
    if (!state.anytime.some((p) => p.id === positionId)) return { error: "You can't clock in for that without a shift." };
    if (!(await insertPunch({ personId: person.id, shiftId: null, positionId, showTypeId: null, clockIn: now, source: "self" })))
      return { error: "You're already clocked in." };
    revalidatePath("/", "layout");
    return { ok: "You're clocked in." };
  }
  if (!state.shift) return { error: "You don't have a shift to clock in for." };
  if (!state.shift.canClockIn)
    return {
      error:
        state.shift.earlyMinutes === null
          ? `You can clock in on ${formatDay(state.shift.startsAt)}, the day of your shift.`
          : `You can clock in from ${formatTime(state.shift.opensAt)}, ${state.shift.earlyMinutes} minutes before your shift.`,
    };
  if (!state.positions.some((p) => p.id === positionId)) return { error: "You aren't approved for that position." };
  const db = await getDb();
  const [shift] = await db
    .select({ showTypeId: events.showTypeId })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, state.shift.id));
  if (
    !(await insertPunch({
      personId: person.id,
      shiftId: state.shift.id,
      positionId,
      showTypeId: shift?.showTypeId ?? null,
      clockIn: now,
      source: "self",
    }))
  )
    return { error: "You're already clocked in." };
  revalidatePath("/", "layout");
  return { ok: "You're clocked in." };
}

/** Saves a clock-in; false when the person already has one open (two taps, or two phones, at once). */
async function insertPunch(values: typeof timePunches.$inferInsert) {
  const db = await getDb();
  try {
    // With a shift, show type or position the database uses theirs instead (migration 0056).
    await db.insert(timePunches).values({ departmentId: await homeDepartment(values.personId), ...values });
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) return false;
    throw error;
  }
}

/** Ends the open clock-in. The time then waits on Time Clock › Manage time sheets for approval. */
export async function clockOut(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then clock out." };
  // A note is required, usually the event and position worked (Jake, 2026-10-16).
  const note = z
    .string()
    .trim()
    .max(500)
    .safeParse(form.get("note") ?? "").data;
  if (!note) return { error: "Add a note, like the event and position you worked, then clock out." };
  const open = await openPunch(person.id);
  if (!open) return { error: "You're not clocked in." };
  const db = await getDb();
  const at = nowLocal();
  // Clocking out during a break ends the break then.
  const [done] = await db
    .update(timePunches)
    .set({ clockOut: at, notes: open.notes ? `${open.notes}\n${note}` : note, ...(open.breakStartedAt ? endBreakAt(open, at) : {}) })
    .where(and(eq(timePunches.id, open.id), isNull(timePunches.clockOut)))
    .returning({ id: timePunches.id });
  revalidatePath("/", "layout");
  if (!done) return { error: "You're not clocked in." };
  return { ok: "You're clocked out. Your hours were sent for approval." };
}

/**
 * Auto Clock-Out (Jake, 2026-10-16): while someone is on the clock with CallTime
 * open, their phone reports where it is every few minutes. Farther than the
 * Admin settings distance from the office and every venue (allowing for how
 * rough the reading is) clocks them out then, with a note saying why.
 */
export async function reportLocation(lat: number, lng: number, accuracyMeters: number, token?: string): Promise<{ clockedOut?: string } | null> {
  if (!features().clockIn || !features().autoClockOut || ![lat, lng, accuracyMeters].every(Number.isFinite)) return null;
  const form = new FormData();
  if (token) form.set("token", token);
  const person = await clockPerson(form);
  if (!person) return null;
  const { places, miles } = await autoClockOut();
  if (miles == null || !places.length) return null;
  const near = nearestPlace(places, { lat, lng })!;
  // A rough reading could be closer than it looks, so only its nearest possible spot counts.
  if (near.miles - accuracyMeters / 1609.34 <= miles) return null;
  const open = await openPunch(person.id);
  if (!open) return null;
  const at = nowLocal();
  const away = `${Math.round(near.miles * 10) / 10} miles from ${near.place.name}`;
  const state = await clockState(person.id, at);
  const note = [state.open?.suggestedNote, `Auto clocked out: ${away}`].filter(Boolean).join(" · ");
  const db = await getDb();
  const [done] = await db
    .update(timePunches)
    .set({ clockOut: at, notes: open.notes ? `${open.notes}\n${note}` : note, ...(open.breakStartedAt ? endBreakAt(open, at) : {}) })
    .where(and(eq(timePunches.id, open.id), isNull(timePunches.clockOut)))
    .returning({ id: timePunches.id });
  if (!done) return null;
  await audit("punch.auto_out", `Auto clocked out ${person.firstName} ${person.lastName}: ${away}.`, { personId: person.id }, person);
  await notify(person.id, "clockout", {
    subject: "You were clocked out automatically",
    text: `You were clocked out at ${formatTime(at)}, ${away}. If that's wrong, tell your administrator so they can fix your time.`,
  });
  revalidatePath("/", "layout");
  return { clockedOut: `You were clocked out automatically at ${formatTime(at)}, ${away}.` };
}

/**
 * Take a Break (Jake, 2026-10-15): the time worked stops counting until they
 * tap Clock Back In. With `back` set, it ends the break.
 */
export async function takeBreak(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then try that again." };
  const open = await openPunch(person.id);
  if (!open) return { error: "You're not clocked in." };
  const db = await getDb();
  const at = nowLocal();
  if (form.get("back") === "1") {
    if (!open.breakStartedAt) return { ok: "You're back on the clock." };
    await db
      .update(timePunches)
      .set(endBreakAt(open, at))
      .where(and(eq(timePunches.id, open.id), isNotNull(timePunches.breakStartedAt)));
    revalidatePath("/", "layout");
    return { ok: "You're back on the clock." };
  }
  if (open.breakStartedAt) return { ok: "You're already on a break." };
  await db
    .update(timePunches)
    .set({ breakStartedAt: at })
    .where(and(eq(timePunches.id, open.id), isNull(timePunches.clockOut), isNull(timePunches.breakStartedAt)));
  revalidatePath("/", "layout");
  return { ok: "You're on a break. Your time is paused until you clock back in." };
}

/**
 * Crew picking up an open shift or a shift a coworker released, from their
 * dashboard or My schedule. They must still pass pickupCandidates. For open
 * shifts, if someone beat them to that spot, they get another open spot for
 * the same game and position when there is one.
 */
export async function pickUpShift(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  if (!features().pickups) return { error: "Picking up shifts is turned off." };
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then pick up the shift." };
  if (form.get("cancel") === "1") return cancelPickupRequest(person.id, form);
  const released = form.get("released") === "1";
  const shiftId = Number(form.get("shiftId"));
  const eventId = Number(form.get("eventId"));
  const positionId = Number(form.get("positionId"));
  const offer = (await openShiftsFor(person.id, nowLocal())).find((o) =>
    released ? o.released && o.shiftId === shiftId : !o.released && o.eventId === eventId && o.positionId === positionId,
  );
  if (!offer)
    return {
      error: released ? "Someone else already picked up that shift, or it was taken back." : "That open shift isn't available to you anymore.",
    };
  if (offer.requested) return { ok: "You already asked for that shift. An administrator will approve it." };
  const db = await getDb();
  // The database keeps one pending request per person and shift, so a double tap files it once.
  const [filed] = await db
    .insert(pickupRequests)
    .values({
      personId: person.id,
      eventId: offer.eventId,
      positionId: offer.positionId,
      shiftId: released ? offer.shiftId : null,
      createdAt: nowLocal(),
    })
    .onConflictDoNothing()
    .returning({ id: pickupRequests.id });
  if (!filed) return { ok: "You already asked for that shift. An administrator will approve it." };
  // Pickups that need no administrator (Admin settings › Scheduling, Jake 2026-11-01) go straight onto their schedule.
  if (rules().pickupApproval === "auto") {
    const [req] = await db
      .update(pickupRequests)
      .set({ status: "approved", decidedAt: nowLocal() })
      .where(and(eq(pickupRequests.id, filed.id), eq(pickupRequests.status, "pending")))
      .returning();
    const result = req ? await approveClaimedPickup(req, true) : { error: "That shift was already handled." };
    if (result.error) await db.delete(pickupRequests).where(eq(pickupRequests.id, filed.id));
    return result.error ? result : { ok: `You're on ${offer.title}, ${offer.positionName}. It's on your schedule.` };
  }
  await audit(
    "shift.pickup_requested",
    `asked to pick up ${offer.released ? `${offer.released.byName}'s released shift` : "an open shift"}: ${shiftLine(offer)}.`,
    { eventId: offer.eventId, personId: person.id },
    person,
  );
  const who = `${person.firstName} ${person.lastName}`;
  const pickupAlert = {
    subject: `${who} asked to pick up a shift`,
    text: `${who} asked to pick up ${offer.released ? `${offer.released.byName}'s released shift` : "an open shift"}: ${shiftLine(offer)}.`,
    shifts: [{ title: offer.title, position: offer.positionName, startsAt: offer.startsAt, endsAt: offer.endsAt }],
    sender: who,
  };
  await notifyAdmins("pickup_asked", pickupAlert, person.id);
  await notifySchedulers("pickup_asked", offer, pickupAlert, person.id);
  revalidatePath("/", "layout");
  return {
    ok: `Request sent for ${offer.title}, ${offer.positionName}. An administrator will approve it, and you'll be told once it's on your schedule.`,
  };
}

/** An employee withdrawing their pickup request before it's approved. */
async function cancelPickupRequest(personId: number, form: FormData): Promise<ClockResult> {
  const db = await getDb();
  const which =
    form.get("released") === "1"
      ? eq(pickupRequests.shiftId, Number(form.get("shiftId")))
      : and(
          isNull(pickupRequests.shiftId),
          eq(pickupRequests.eventId, Number(form.get("eventId"))),
          eq(pickupRequests.positionId, Number(form.get("positionId"))),
        );
  await db.delete(pickupRequests).where(and(eq(pickupRequests.personId, personId), eq(pickupRequests.status, "pending"), which));
  revalidatePath("/", "layout");
  return { ok: "Request cancelled." };
}

const shiftLine = (s: { title: string; positionName: string; startsAt: string; endsAt: string }) =>
  `${s.title}, ${s.positionName}, ${formatDay(s.startsAt)} ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
const hoursText = (h: number) => `${Math.round(h * 10) / 10} ${h === 1 ? "hr" : "hrs"}`;

type PickupRequest = typeof pickupRequests.$inferSelect;

/** The game, position and times a pickup request is for, to name it in messages. */
async function requestShift(req: PickupRequest) {
  const db = await getDb();
  const [row] = await db
    .select({ title: events.title, positionName: positions.name, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(req.shiftId ? eq(shifts.id, req.shiftId) : and(eq(shifts.eventId, req.eventId), eq(shifts.positionId, req.positionId)))
    .limit(1);
  return row;
}

/** Turns down pending pickup requests and tells each person why. */
async function declineRequests(reqs: PickupRequest[], why: string) {
  if (!reqs.length) return;
  const db = await getDb();
  const now = nowLocal();
  await db
    .update(pickupRequests)
    .set({ status: "denied", decidedAt: now })
    .where(
      and(
        inArray(
          pickupRequests.id,
          reqs.map((r) => r.id),
        ),
        eq(pickupRequests.status, "pending"),
      ),
    );
  for (const r of reqs) {
    const shift = await requestShift(r);
    await notify(r.personId, "changed", {
      subject: "Shift pickup not approved",
      text: shift ? `Your request to pick up ${shiftLine(shift)} wasn't approved: ${why}` : `Your shift pickup request wasn't approved: ${why}`,
    });
  }
}

/**
 * An administrator approving a pickup request from the dashboard header
 * (Jake, 2026-10-15). The person must still be able to work it (qualified,
 * free, hours left). A released shift becomes theirs and the person who
 * released it is marked unavailable then; an open shift fills one open spot.
 * Anyone else asking for that shift is told it went to someone else.
 */
export async function approvePickup(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  await requirePower("requests");
  const db = await getDb();
  await requireRequestHere(form);
  // Claimed first, so two approvals at once (a double tap, or two admins) can't both fill a spot.
  // It goes back to pending if it can't be approved after all.
  const [req] = await db
    .update(pickupRequests)
    .set({ status: "approved", decidedAt: nowLocal() })
    .where(and(eq(pickupRequests.id, id.safeParse(form.get("id")).data ?? 0), eq(pickupRequests.status, "pending")))
    .returning();
  if (!req) return { error: "That request was already handled." };
  const result = await approveClaimedPickup(req);
  if (result.error)
    await db
      .update(pickupRequests)
      .set({ status: "pending", decidedAt: null })
      .where(and(eq(pickupRequests.id, req.id), eq(pickupRequests.status, "approved")));
  return result;
}

async function approveClaimedPickup(req: PickupRequest, auto = false): Promise<NonNullable<ClockResult>> {
  const said = auto ? "Automatically approved" : "Approved";
  const db = await getDb();
  const [person] = await db
    .select({ id: people.id, name: people.name, firstName: people.firstName, lastName: people.lastName })
    .from(people)
    .where(eq(people.id, req.personId));
  if (!person) return { error: "That employee isn't on staff anymore." };
  const cantWork = `${person.firstName} can't take it anymore: they're no longer free then, qualified for it, or under their weekly hours. You can still add them in the crew picker.`;
  const now = nowLocal();
  let line: string;
  let others: PickupRequest[];
  if (req.shiftId) {
    const [shift] = await releasedShifts(now, { shiftId: req.shiftId });
    if (!shift) return { error: "That shift was taken back or already filled." };
    if (!sentTo(shift, person.id) || !(await pickupCandidates(shift)).some((c) => c.id === person.id)) return { error: cantWork };
    // The shift's window becomes unavailable time for the person who released it,
    // split at midnight when the shift runs past it.
    const startDay = shift.startsAt.slice(0, 10);
    const endDay = shift.endsAt.slice(0, 10);
    const endTime = shift.endsAt.slice(11, 16);
    const notes = `Released shift: ${shift.title}, ${shift.positionName}`;
    const slots = [{ startDay, startTime: shift.startsAt.slice(11, 16), endTime: endDay === startDay ? endTime : "23:59" }];
    if (endDay !== startDay && endTime !== "00:00") slots.push({ startDay: endDay, startTime: "00:00", endTime });
    // Taking the shift and blocking the releaser's time happen together, or not at all.
    const taken = await db.transaction(async (tx) => {
      const [taken] = await tx
        .update(shifts)
        .set({ personId: person.id, status: "confirmed", seenAt: null, releasedAt: null, releaseNote: null, releasedTo: null })
        .where(and(eq(shifts.id, shift.id), eq(shifts.personId, shift.personId!), isNotNull(shifts.releasedAt)))
        .returning({ id: shifts.id });
      if (taken) await tx.insert(availabilitySlots).values(slots.map((x) => ({ ...x, personId: shift.personId!, notes, createdAt: now })));
      return taken;
    });
    if (!taken) return { error: "That shift was taken back or already filled." };
    await db
      .update(shiftReleases)
      .set({ outcome: "picked_up", pickedUpById: person.id, endedAt: now })
      .where(and(eq(shiftReleases.shiftId, shift.id), isNull(shiftReleases.outcome)));
    line = shiftLine(shift);
    await audit("shift.picked_up", `${said} ${person.name} picking up ${shift.releasedByName}'s released shift: ${line}.`, {
      eventId: shift.eventId,
      personId: person.id,
    });
    await notify(shift.personId!, "changed", {
      subject: "Your released shift was picked up",
      text: `${person.name} picked up ${line}. It's off your schedule, and you're marked unavailable for that time.`,
    });
    others = await db
      .select()
      .from(pickupRequests)
      .where(and(eq(pickupRequests.shiftId, shift.id), eq(pickupRequests.status, "pending"), ne(pickupRequests.id, req.id)));
  } else {
    // A pickup can be approved automatically for an employee working in another department.
    const event = await getEvent(req.eventId, { anyDepartment: true });
    const open = event?.shifts.filter((s) => s.positionId === req.positionId && s.pickup && !s.personId && s.publishedAt && s.startsAt > now) ?? [];
    if (!event || !open.length) return { error: "That open shift is already filled." };
    if (!(await pickupCandidates({ ...open[0], showTypeId: event.showTypeId })).some((c) => c.id === person.id)) return { error: cantWork };
    let taken = false;
    for (const spot of open) {
      const [row] = await db
        .update(shifts)
        .set({ personId: person.id, status: "confirmed", seenAt: null })
        .where(and(eq(shifts.id, spot.id), isNull(shifts.personId)))
        .returning({ id: shifts.id });
      if ((taken = !!row)) break;
    }
    if (!taken) return { error: "That open shift is already filled." };
    line = shiftLine({ ...open[0], title: event.title });
    await audit("shift.picked_up", `${said} ${person.name} picking up an open shift: ${line}.`, { eventId: event.id, personId: person.id });
    // When that was the last spot, everyone else asking for it is told.
    others =
      open.length > 1
        ? []
        : await db
            .select()
            .from(pickupRequests)
            .where(
              and(
                isNull(pickupRequests.shiftId),
                eq(pickupRequests.eventId, req.eventId),
                eq(pickupRequests.positionId, req.positionId),
                eq(pickupRequests.status, "pending"),
                ne(pickupRequests.id, req.id),
              ),
            );
  }
  await notify(person.id, "changed", { subject: "Shift pickup approved", text: `You're on ${line}. It's on your schedule.` });
  await declineRequests(others, "someone else was approved for it.");
  revalidatePath("/", "layout");
  return { ok: `Approved. ${person.firstName} ${person.lastName} is on ${line}.` };
}

/** Pickup requests are handled by an administrator of the game's department. */
async function requireRequestHere(form: FormData) {
  const db = await getDb();
  const [asked] = await db
    .select({ eventId: pickupRequests.eventId })
    .from(pickupRequests)
    .where(eq(pickupRequests.id, id.safeParse(form.get("id")).data ?? 0));
  if (asked) await requireHere(events, asked.eventId);
}

/** An administrator turning down a pickup request. */
export async function declinePickup(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  await requirePower("requests");
  const db = await getDb();
  await requireRequestHere(form);
  const [req] = await db
    .select()
    .from(pickupRequests)
    .where(and(eq(pickupRequests.id, id.safeParse(form.get("id")).data ?? 0), eq(pickupRequests.status, "pending")));
  if (!req) return { error: "That request was already handled." };
  await declineRequests([req], "an administrator declined it.");
  await audit("shift.pickup_declined", `Declined ${await personName(req.personId)}'s shift pickup request.`, {
    eventId: req.eventId,
    personId: req.personId,
  });
  revalidatePath("/", "layout");
  return { ok: "Request declined." };
}

/** One of the person's published shifts they can still release, or why they can't. */
async function releasable(person: { id: number }, shiftId: number | undefined) {
  const db = await getDb();
  const [shift] = await db
    .select()
    .from(shifts)
    .where(eq(shifts.id, shiftId ?? 0));
  if (!shift || shift.personId !== person.id || !shift.publishedAt) return { error: "That shift isn't on your schedule anymore." };
  if (shift.startsAt <= nowLocal()) return { error: "That shift has already started, so it can't be released. Talk to your scheduler." };
  const open = await openPunch(person.id);
  if (open?.shiftId === shift.id) return { error: "You're clocked in for that shift, so it can't be released." };
  return { shift };
}

// No hours left: employees don't see coworkers' hours (Jake, 2026-10-15); administrators do when approving.
export type ReleaseCandidate = { id: number; firstName: string; lastName: string; photoVersion: string | null };

/**
 * Coworkers the person can send a shift release to: qualified for the
 * position and show type, free for the whole shift, and under their weekly hours.
 */
export async function releaseCandidates(shiftId: number, token?: string): Promise<{ error?: string; people?: ReleaseCandidate[] }> {
  if (!features().pickups) return { error: "Releasing shifts is turned off." };
  const form = new FormData();
  if (token) form.set("token", token);
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then release the shift." };
  const found = await releasable(person, shiftId);
  if (!found.shift) return { error: found.error };
  const [event] = await (await getDb()).select({ showTypeId: events.showTypeId }).from(events).where(eq(events.id, found.shift.eventId));
  const list = await pickupCandidates({ ...found.shift, showTypeId: event?.showTypeId ?? null });
  return {
    people: list
      .map(({ id, firstName, lastName, photoVersion }) => ({ id, firstName, lastName, photoVersion }))
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName)),
  };
}

export type CrewMember = {
  id: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  positionName: string;
  startsAt: string;
  endsAt: string;
  you: boolean;
};
export type CrewListResult = { error?: string; crews?: { label: string | null; members: CrewMember[]; open: number }[] };

/**
 * The Crew List button on an employee's shift (Jake, 2026-10-16): who else is
 * working that game, by position, from the published schedule. Both crews of a
 * game with two show types. Only for someone on the shift.
 */
export async function crewList(shiftId: number, token?: string): Promise<CrewListResult> {
  const form = new FormData();
  if (token) form.set("token", token);
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again to see the crew." };
  const db = await getDb();
  const [mine] = await db
    .select({ eventId: shifts.eventId, personId: shifts.personId })
    .from(shifts)
    .where(eq(shifts.id, z.number().int().parse(shiftId)));
  if (!mine || mine.personId !== person.id) return { error: "That shift isn't on your schedule anymore." };
  const event = await getEvent(mine.eventId, { anyDepartment: true }); // their own shift, in any of their departments
  if (!event) return { error: "That game isn't on the schedule anymore." };
  const group = await getEventGroup(event);
  const on = group.flatMap((e) => e.shifts).filter((s) => s.personId && s.publishedAt);
  const ids = [...new Set(on.map((s) => s.personId!))];
  const [crew, photos, types] = await Promise.all([
    ids.length
      ? db.select({ id: people.id, firstName: people.firstName, lastName: people.lastName }).from(people).where(inArray(people.id, ids))
      : [],
    ids.length
      ? db
          .select({ personId: personPhotos.personId, updatedAt: personPhotos.updatedAt })
          .from(personPhotos)
          .where(inArray(personPhotos.personId, ids))
      : [],
    db.select({ id: showTypes.id, name: showTypes.name }).from(showTypes),
  ]);
  return {
    crews: group.map((e) => ({
      label: group.length > 1 ? (types.find((t) => t.id === e.showTypeId)?.name ?? null) : null,
      open: e.shifts.filter((s) => !s.personId).length,
      members: e.shifts
        .filter((s) => s.personId && s.publishedAt)
        .flatMap((s) => {
          const p = crew.find((c) => c.id === s.personId);
          if (!p) return [];
          const photoVersion = photos.find((ph) => ph.personId === p.id)?.updatedAt ?? null;
          return [{ ...p, photoVersion, positionName: s.positionName, startsAt: s.startsAt, endsAt: s.endsAt, you: p.id === person.id }];
        }),
    })),
  };
}

/**
 * The Matchup Preview button on an employee's shift (Jake, 2026-10-26): both
 * teams' records, rankings, streaks, last results and stat leaders, from
 * ESPN and NCAA.com (src/lib/matchup.ts). Only for someone on the shift.
 */
export async function matchupPreview(shiftId: number, token?: string): Promise<MatchupResult> {
  const form = new FormData();
  if (token) form.set("token", token);
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again to see the matchup." };
  if (!features().matchup) return { error: "Matchup Preview is turned off." };
  const db = await getDb();
  const [mine] = await db
    .select({ personId: shifts.personId, title: events.title, sport: events.sport, startsAt: events.startsAt, showTypeName: showTypes.name })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .leftJoin(showTypes, eq(showTypes.id, events.showTypeId))
    .where(eq(shifts.id, z.number().int().parse(shiftId)));
  if (!mine || mine.personId !== person.id) return { error: "That shift isn't on your schedule anymore." };
  return loadMatchup(mine);
}

/**
 * Crew releasing one of their published, upcoming shifts to the coworkers
 * they pick (sendTo) from those who can work it. It stays theirs until one of
 * them picks it up and an administrator approves.
 */
export async function releaseShift(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  if (!features().pickups) return { error: "Releasing shifts is turned off." };
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then release the shift." };
  // A reason is required (Jake, 2026-10-15); it shows on the Released Shifts report.
  const note = z
    .string()
    .trim()
    .max(500)
    .safeParse(form.get("note") ?? "").data;
  if (!note) return { error: "Give a reason for releasing the shift." };
  const found = await releasable(person, id.safeParse(form.get("shiftId")).data);
  if (!found.shift) return { error: found.error };
  const shift = found.shift;
  if (shift.releasedAt) return { ok: "That shift is already released." };
  const db = await getDb();
  const now = nowLocal();
  const [event] = await db.select({ showTypeId: events.showTypeId }).from(events).where(eq(events.id, shift.eventId));
  const eligible = await pickupCandidates({ ...shift, showTypeId: event?.showTypeId ?? null });
  // Only the people they checked (Jake, 2026-10-15), and only while they can still work it.
  const chosen = new Set(form.getAll("sendTo").map(Number));
  const candidates = eligible.filter((c) => chosen.has(c.id));
  if (eligible.length && !candidates.length) return { error: "Check at least one person to send the shift to." };
  await db
    .update(shifts)
    .set({ releasedById: person.id, releasedAt: now, releaseNote: note, releasedTo: eligible.length ? candidates.map((c) => c.id) : null })
    .where(eq(shifts.id, shift.id));

  const [released] = await releasedShifts(now, { shiftId: shift.id });
  await db.insert(shiftReleases).values({
    personId: person.id,
    shiftId: shift.id,
    eventId: shift.eventId,
    label: released ? shiftLine(released) : formatDay(shift.startsAt),
    note,
    releasedAt: now,
  });
  await audit(
    "shift.released",
    `released ${released ? shiftLine(released) : `a shift on ${formatDay(shift.startsAt)}`}${note ? ` (note: ${note})` : ""}; sent to ${candidates.length ? candidates.map((c) => c.name).join(", ") : "no one (no one could work it)"}.`,
    { eventId: shift.eventId, personId: person.id },
    person,
  );
  if (released) {
    const releaseAlert = {
      subject: `${person.firstName} ${person.lastName} released a shift`,
      text: [
        `${person.firstName} ${person.lastName} released ${shiftLine(released)}.`,
        `Reason: ${note}`,
        candidates.length ? `Sent to: ${candidates.map((c) => c.name).join(", ")}` : "No one qualified was free to send it to.",
      ].join("\n"),
      shifts: [{ title: released.title, position: released.positionName, startsAt: released.startsAt, endsAt: released.endsAt }],
      sender: `${person.firstName} ${person.lastName}`,
    };
    await notifyAdmins("released", releaseAlert, person.id);
    await notifySchedulers("released", released, releaseAlert, person.id);
  }
  // A few at a time, so a long list doesn't send dozens of emails at once.
  for (let i = 0; released && i < candidates.length; i += 5) {
    await Promise.all(
      candidates.slice(i, i + 5).map((c) =>
        notify(c.id, "pickup", {
          subject: `Shift available: ${released.title}`,
          text: [
            `${person.firstName} ${person.lastName} released ${shiftLine(released)} (${hoursText(hoursBetween(released.startsAt, released.endsAt))}) and sent it to you.`,
            note && `Note: ${note}`,
            "Pick it up from your dashboard or My schedule.",
          ]
            .filter(Boolean)
            .join("\n"),
        }),
      ),
    );
  }
  revalidatePath("/", "layout");
  return {
    ok: candidates.length
      ? `Your shift is released and was sent to ${candidates.length === 1 ? candidates[0].name : `${candidates.length} people`}. It stays yours until someone picks it up${rules().pickupApproval === "auto" ? "" : " and an administrator approves"}.`
      : "Your shift is released, but no one qualified is free then right now. It stays yours until someone picks it up, so let your scheduler know.",
  };
}

/** Taking back a released shift before anyone picks it up. */
export async function takeBackShift(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then take the shift back." };
  const shiftId = id.safeParse(form.get("shiftId")).data ?? 0;
  const db = await getDb();
  const [back] = await db
    .update(shifts)
    .set(NOT_RELEASED)
    .where(and(eq(shifts.id, shiftId), eq(shifts.personId, person.id), isNotNull(shifts.releasedAt)))
    .returning({ id: shifts.id, eventId: shifts.eventId, startsAt: shifts.startsAt });
  if (back) {
    await db
      .update(shiftReleases)
      .set({ outcome: "taken_back", endedAt: nowLocal() })
      .where(and(eq(shiftReleases.shiftId, back.id), isNull(shiftReleases.outcome)));
    await declineRequests(
      await db
        .select()
        .from(pickupRequests)
        .where(and(eq(pickupRequests.shiftId, back.id), eq(pickupRequests.status, "pending"))),
      `${person.firstName} ${person.lastName} took the shift back.`,
    );
    await audit(
      "shift.taken_back",
      `took back their released shift on ${formatDay(back.startsAt)}.`,
      { eventId: back.eventId, personId: person.id },
      person,
    );
  }
  revalidatePath("/", "layout");
  return back ? { ok: "You took the shift back. It's no longer up for pickup." } : { error: "Someone already picked up that shift." };
}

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
  await requireHere(showTypes, showTypeId);
  const clockIn = fromInputValue(parsed.data.clockIn);
  const clockOut = onlyClockIn || !parsed.data.clockOut ? null : fromInputValue(parsed.data.clockOut);
  if (!onlyClockIn && !clockOut) return { error: "Pick the clock-out time, or check Only clock in." };
  if (clockOut && clockOut <= clockIn) return { error: "Clock out has to be after clock in." };

  const db = await getDb();
  const [approved] = await db
    .select()
    .from(personPositionShowTypes)
    .where(
      and(
        eq(personPositionShowTypes.personId, personId),
        eq(personPositionShowTypes.positionId, positionId),
        eq(personPositionShowTypes.showTypeId, showTypeId),
      ),
    );
  if (!approved) return { error: "That person isn't set up for that show type and position." };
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

// Leave

/**
 * A leave request from the Leave tab (person picked) or a crew member's My
 * schedule page (person from their link). It waits for an admin to approve.
 */
export async function requestLeave(_prev: { error?: string; ok?: string } | null, form: FormData) {
  if (!features().leave) return { error: "Leave requests are turned off." };
  const parsed = z
    .object({
      personId: id.optional(),
      token: z.string().optional(),
      startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(2000).optional(),
    })
    .safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => v !== "")));
  if (!parsed.success) return { error: "Pick the employee and the dates of leave." };
  const { startDay, endDay, notes, token } = parsed.data;
  if (!token) await requireRole("scheduler");
  const personId = token ? (await personByScheduleToken(token))?.id : parsed.data.personId;
  if (!personId) return { error: "Pick the employee." };
  if (endDay < startDay) return { error: "The last day can't be before the first day." };
  if (addDays(startDay, rules().leaveMaxDays) <= endDay)
    return { error: `Leave can be at most ${rules().leaveMaxDays} days. Split longer leave into parts.` };

  const db = await getDb();
  const [filed] = await db
    .insert(leaveRequests)
    .values({ personId, startDay, endDay, notes: notes || null, createdAt: nowLocal() })
    .returning();
  // Leave that needs no administrator (Admin settings › Scheduling, Jake 2026-11-01) is approved on the spot.
  const auto = rules().leaveApproval === "auto";
  if (auto) await markLeaveApproved(filed);
  const [who] = await db.select({ firstName: people.firstName, lastName: people.lastName }).from(people).where(eq(people.id, personId));
  const name = who ? `${who.firstName} ${who.lastName}` : "Someone";
  const dates = startDay === endDay ? formatDay(`${startDay} 00:00:00`) : `${formatDay(`${startDay} 00:00:00`)} – ${formatDay(`${endDay} 00:00:00`)}`;
  await notifyAdmins(
    "leave_asked",
    {
      subject: auto ? `${name} is on leave` : `${name} requested leave`,
      text: `${name} ${auto ? "took" : "asked for"} leave: ${dates}.${auto ? " It was approved automatically." : ""}${notes ? `\nNote: ${notes}` : ""}`,
      sender: name,
    },
    (await viewer())?.id ?? personId,
  );
  if (auto) {
    await audit("leave.approved", `${name}'s leave, ${startDay} to ${endDay}, was approved automatically.`, { personId });
    revalidatePath("/", "layout");
    return { ok: "Leave approved. Those days are marked unavailable." };
  }
  revalidatePath("/leave");
  if (token) revalidatePath(`/my/${token}`);
  return { ok: "Leave request sent. An administrator will approve it." };
}

/** Approves leave: every day in it becomes unavailable for that person. */
export async function approveLeave(form: FormData) {
  await requirePower("leave");
  const leaveId = id.parse(form.get("id"));
  const db = await getDb();
  const [leave] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveId));
  if (!leave) return;
  await requirePeopleHere(leave.personId); // an administrator of any of their departments (Jake, 2026-11-01)
  await markLeaveApproved(leave);
  await audit("leave.approved", `Approved ${await personName(leave.personId)}'s leave, ${leave.startDay} to ${leave.endDay}.`, {
    personId: leave.personId,
  });
  revalidatePath("/", "layout");
}

/** Approves a leave request: every day in it becomes unavailable for that person. */
async function markLeaveApproved(leave: typeof leaveRequests.$inferSelect) {
  const db = await getDb();
  const leaveId = leave.id;
  const days: string[] = [];
  for (let d = leave.startDay; d <= leave.endDay; d = addDays(d, 1)) days.push(d);
  const reason = leave.notes ? `Leave: ${leave.notes}`.slice(0, 200) : "Leave";
  await db.transaction(async (tx) => {
    await tx.update(leaveRequests).set({ status: "approved", decidedAt: nowLocal() }).where(eq(leaveRequests.id, leaveId));
    await tx
      .insert(unavailability)
      .values(days.map((day) => ({ personId: leave.personId, day, reason, leaveRequestId: leave.id })))
      .onConflictDoNothing();
  });
}

/** Denies leave, or takes back an approval (freeing the days it marked unavailable). */
export async function denyLeave(form: FormData) {
  await requirePower("leave");
  const leaveId = id.parse(form.get("id"));
  const db = await getDb();
  const [asked] = await db.select({ personId: leaveRequests.personId }).from(leaveRequests).where(eq(leaveRequests.id, leaveId));
  if (asked) await requirePeopleHere(asked.personId);
  const leave = await db.transaction(async (tx) => {
    const [leave] = await tx.update(leaveRequests).set({ status: "denied", decidedAt: nowLocal() }).where(eq(leaveRequests.id, leaveId)).returning();
    await tx.delete(unavailability).where(eq(unavailability.leaveRequestId, leaveId));
    return leave;
  });
  if (leave)
    await audit("leave.denied", `Denied ${await personName(leave.personId)}'s leave, ${leave.startDay} to ${leave.endDay}.`, {
      personId: leave.personId,
    });
  revalidatePath("/", "layout");
}

/**
 * Sets a position's digital, VB, linear and football pay rates (the time card). Staff approved for the
 * position later get this rate; with "applyToStaff" everyone who already has
 * the position gets it too.
 */
export async function setPositionRate(_prev: { error?: string; ok?: string } | null, form: FormData) {
  await requirePower("payroll");
  const positionId = id.parse(form.get("positionId"));
  await requireHere(positions, positionId);
  const db = await getDb();
  const [position] = await db.select().from(positions).where(eq(positions.id, positionId));
  if (!position) return { error: "That position was deleted." };
  const rates = position.hourlyOnly ? formHourlyOnly(form) : formRates(form);
  if (!rates) return { error: "Enter a dollar amount, like 12.50." };
  const updated = await db.transaction(async (tx) => {
    await tx.update(positions).set(rates).where(eq(positions.id, positionId));
    if (form.get("applyToStaff") !== "on") return 0;
    return position.hourlyOnly
      ? await applyHourlyOnly(tx, positionId, rates)
      : (await tx.update(personPositions).set(rates).where(eq(personPositions.positionId, positionId)).returning()).length;
  });
  await audit(
    "rates.changed",
    `Changed ${position.name}'s pay rates${updated ? ` and updated ${updated} ${updated === 1 ? "person" : "people"}` : ""}.`,
  );
  revalidatePath("/", "layout");
  return { ok: updated ? `Saved, and updated ${updated} ${updated === 1 ? "person" : "people"}.` : "Saved." };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The person an availability change is for: from their My schedule link, or picked by an admin. */
async function availabilityPerson(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (token) return (await personByScheduleToken(token))?.id;
  await requireRole("scheduler");
  return id.safeParse(form.get("personId")).data;
}

/**
 * Saves a time someone isn't available: a date, start and end times (or all
 * day), weekdays it repeats on, and an optional last date. With slotId, it
 * replaces that slot (the whole repeating series).
 */
export async function saveAvailability(_prev: { error?: string; ok?: string } | null, form: FormData) {
  if (!features().availability) return { error: "Availability is turned off." };
  const personId = await availabilityPerson(form);
  if (!personId) return { error: "Pick the employee." };
  const startDay = String(form.get("startDay") ?? "");
  if (!DAY.test(startDay)) return { error: "Pick a date." };
  const allDay = form.get("allDay") === "on";
  const startTime = allDay ? null : String(form.get("startTime") ?? "");
  const endTime = allDay ? null : String(form.get("endTime") ?? "");
  if (!allDay && (!TIME.test(startTime!) || !TIME.test(endTime!))) return { error: "Pick a start and end time." };
  if (!allDay && endTime! <= startTime!) return { error: "The end time has to be after the start time." };
  const repeat = [...new Set(form.getAll("repeatDays").map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  const untilDay = repeat.length && form.get("ends") === "on" ? String(form.get("untilDay") ?? "") : null;
  if (untilDay !== null && !DAY.test(untilDay)) return { error: "Pick the date it ends." };
  if (untilDay && untilDay < startDay) return { error: "The end date can't be before the start date." };
  const notes =
    String(form.get("notes") ?? "")
      .trim()
      .slice(0, 500) || null;
  const values = { personId, startDay, startTime, endTime, repeatDays: repeat.join(","), untilDay, notes };

  const db = await getDb();
  const slotId = id.safeParse(form.get("slotId")).data;
  if (slotId) {
    const [row] = await db
      .update(availabilitySlots)
      .set({ ...values, updatedAt: nowLocal() })
      .where(and(eq(availabilitySlots.id, slotId), eq(availabilitySlots.personId, personId)))
      .returning();
    if (!row) return { error: "That time was already removed." };
  } else {
    await db.insert(availabilitySlots).values({ ...values, createdAt: nowLocal() });
  }
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

/** Removes an unavailable time (every repeat of it). */
export async function deleteAvailability(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const personId = await availabilityPerson(form);
  const slotId = id.safeParse(form.get("slotId")).data;
  if (!personId || !slotId) return { error: "That time was already removed." };
  const db = await getDb();
  await db.delete(availabilitySlots).where(and(eq(availabilitySlots.id, slotId), eq(availabilitySlots.personId, personId)));
  revalidatePath("/", "layout");
  return { ok: "Removed." };
}

export type SignInState = { step: "email" | "code"; email?: string; error?: string; info?: string; testCode?: string } | null;

const MAX_CODE_ATTEMPTS = 5;
const MAX_CODES_PER_15_MIN = 5;
/** Wrong codes allowed for one account in a day; then emailed codes stop until tomorrow and the administrators are told (2026-10-22). */
const MAX_WRONG_CODES_PER_DAY = 20;
const TOO_MANY_WRONG = "Too many wrong codes were tried for this account today. Sign in with your password, or try again tomorrow.";

/** Wrong codes typed for this person in the last 24 hours (each try counts, less the one that worked). */
async function wrongCodesToday(personId: number) {
  const db = await getDb();
  const [row] = await db
    .select({ wrong: sql<number>`coalesce(sum(${loginCodes.attempts}), 0) - count(${loginCodes.usedAt})` })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, personId), gt(loginCodes.createdAt, minutesFromNow(-24 * 60))));
  return Number(row?.wrong ?? 0);
}

/** Tells the administrators once that someone kept guessing an account's sign-in code. */
async function warnAdminsAboutGuessing(person: { id: number; firstName: string; lastName: string; email: string | null }) {
  await audit(
    "signin.locked",
    `Emailed sign-in codes stopped for today for ${person.firstName} ${person.lastName}: too many wrong codes.`,
    { personId: person.id },
    null,
  );
  const db = await getDb();
  const admins = await db
    .select({ email: people.email })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)));
  await Promise.all(
    admins.map((a) =>
      sendEmail(
        a.email,
        "Sign-in codes stopped for an account",
        `Someone typed ${MAX_WRONG_CODES_PER_DAY} wrong sign-in codes for ${person.firstName} ${person.lastName} (${person.email}) today, so emailed codes for that account are stopped until tomorrow. Their password and Face ID still work.\n\nIf ${person.firstName} wasn't trying to sign in, someone may be trying to get into the account.`,
      ),
    ),
  );
}

const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");
const minutesFromNow = (m: number) => toLocal(new Date(toDate(nowLocal()).getTime() + m * 60_000));

/**
 * Step 1 of signing in: emails a 6-digit code to an active staff member. When
 * email isn't set up and SIGN_IN_TEST_CODES=1, the code is shown on screen
 * instead, for testing.
 */
export async function requestSignInCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return { step: "email", error: "Enter your email." };
  // Besides the per-person limit below, one address can't ask for codes for lots of emails (2026-10-25).
  if (!(await allowFromAddress("sign-in-code", 30, 3600)))
    return { step: "email", error: "Too many codes asked for from here. Wait a while, then try again." };
  const sent: SignInState = {
    step: "code",
    email,
    info: `If ${email} is on staff, a sign-in code is on its way. It works for ${rules().codeMinutes} minutes.`,
  };
  const db = await getDb();
  const person = (await staffByEmail(email)) ?? (await firstAdmin(email));
  if (!person) return sent;

  const recent = await db
    .select({ id: loginCodes.id })
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), gt(loginCodes.createdAt, minutesFromNow(-15))));
  if (recent.length >= MAX_CODES_PER_15_MIN) return { step: "code", email, error: "Too many codes asked for. Wait a few minutes, then try again." };
  if ((await wrongCodesToday(person.id)) >= MAX_WRONG_CODES_PER_DAY) return { step: "email", email, error: TOO_MANY_WRONG };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db
    .insert(loginCodes)
    .values({ personId: person.id, codeHash: hashCode(code), expiresAt: minutesFromNow(rules().codeMinutes), createdAt: nowLocal() });
  const emailed = await sendEmail(
    person.email,
    `Your CallTime code: ${code}`,
    `Your sign-in code is ${code}. It works for ${rules().codeMinutes} minutes.\n\nIf you didn't ask for it, you can ignore this email.`,
  );
  if (!emailed && !emailConfigured() && process.env.SIGN_IN_TEST_CODES === "1") return { ...sent, testCode: code };
  if (!emailed) return { step: "email", error: "The code couldn't be emailed. Ask an administrator to check the email setup." };
  return sent;
}

/** The approved, active staff member with this email (any capitals), if there is one. */
async function staffByEmail(email: string) {
  const db = await getDb();
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.approved, true), eq(people.active, true), sql`lower(${people.email}) = ${email}`))
    .orderBy(people.id)
    .limit(1);
  return person;
}

/**
 * A brand-new department has nobody to sign in as. ADMIN_EMAIL names the
 * first administrator: while there is no active administrator, signing in
 * with that email creates their profile (they fill in the rest on Profile).
 */
async function firstAdmin(email: string) {
  if (!process.env.ADMIN_EMAIL || email !== process.env.ADMIN_EMAIL.trim().toLowerCase()) return undefined;
  const db = await getDb();
  const [anyAdmin] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)))
    .limit(1);
  if (anyAdmin) return undefined;
  const [first = "Admin", last = ""] = email
    .split("@")[0]
    .split(/[._-]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  const [person] = await db
    .insert(people)
    .values({ firstName: first, lastName: last || "Admin", email, role: "admin", approved: true, active: true })
    .returning();
  return person;
}

/** Step 2: checks the code, then signs the person in and goes to `next`. */
export async function verifySignInCode(_prev: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "")
    .trim()
    .toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const again = (error: string): SignInState => ({ step: "code", email, error });
  if (code.length !== 6) return again("Enter the 6-digit code from the email.");
  if (!(await allowFromAddress("sign-in-check", 60, 3600))) return again("Too many tries from here. Wait a while, then try again.");
  const db = await getDb();
  const person = await staffByEmail(email);
  if (!person) return again("That code isn't right, or it expired. Ask for a new one.");
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.personId, person.id), isNull(loginCodes.usedAt), gt(loginCodes.expiresAt, nowLocal())))
    .orderBy(desc(loginCodes.id))
    .limit(1);
  if (!latest || latest.attempts >= MAX_CODE_ATTEMPTS) return again("That code isn't right, or it expired. Ask for a new one.");
  const wrongBefore = await wrongCodesToday(person.id);
  if (wrongBefore >= MAX_WRONG_CODES_PER_DAY) return again(TOO_MANY_WRONG);
  // Each try is counted before the code is checked, in one step, so guesses sent all at once still stop at the limit.
  const [tried] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, MAX_CODE_ATTEMPTS), isNull(loginCodes.usedAt)))
    .returning({ attempts: loginCodes.attempts });
  if (!tried) return again("Too many tries. Ask for a new code.");
  const ok = timingSafeEqual(Buffer.from(latest.codeHash), Buffer.from(hashCode(code)));
  if (!ok) {
    if (wrongBefore + 1 === MAX_WRONG_CODES_PER_DAY) {
      await warnAdminsAboutGuessing(person);
      return again(TOO_MANY_WRONG);
    }
    return again(
      tried.attempts >= MAX_CODE_ATTEMPTS ? "Too many tries. Ask for a new code." : "That code isn't right. Check the email and try again.",
    );
  }
  // A code signs in once.
  const [used] = await db
    .update(loginCodes)
    .set({ usedAt: nowLocal() })
    .where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.usedAt)))
    .returning({ id: loginCodes.id });
  if (!used) return again("That code was already used. Ask for a new one.");
  // A brand-new department has no administrator yet: the first person to sign in becomes one.
  const [anyAdmin] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.role, "admin"), eq(people.active, true)))
    .limit(1);
  if (!anyAdmin) await db.update(people).set({ role: "admin" }).where(eq(people.id, person.id));
  await startSession(person.id);
  await markCodeSignIn(person.id);
  const to = safeNext(form.get("next"));
  // The first time they sign in, ask how they want to be notified.
  const then = person.notificationsSetAt ? to : `/welcome?next=${encodeURIComponent(to)}`;
  // No password yet (first sign-in), or they forgot it: make one first, then Face ID (Jake, 2026-10-21).
  const [saved] = await db.select({ personId: passwords.personId }).from(passwords).where(eq(passwords.personId, person.id));
  redirect(!saved || form.get("reset") === "1" ? `/set-password?next=${encodeURIComponent(then)}` : then);
}

export async function signOut() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/sign-in");
}

/**
 * The signed-in person updating what they gave at sign-up, and their photo.
 * Scheduler-only fields (notes, join date, positions) are left alone.
 */
export async function updateMyProfile(form: FormData) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/profile");
  const { notes, joinedOn, ...data } = await personFields(form);
  void notes;
  void joinedOn;
  const db = await getDb();
  await db.update(people).set(data).where(eq(people.id, me.id));
  await savePhoto(me.id, form);
  revalidatePath("/", "layout");
  redirect("/profile?saved=1");
}

/** An administrator setting a PSC's own hourly rate on their profile (Jake, 2026-10-15); blank clears it. */
export async function setPscRate(_prev: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const raw = String(form.get("rate") ?? "").trim();
  const dollars = raw === "" ? null : Number(raw);
  if (dollars != null && !(Number.isFinite(dollars) && dollars >= 0 && dollars <= 1000)) return { error: "Enter a rate between $0 and $1,000." };
  const db = await getDb();
  await db
    .update(people)
    .set({ pscRateCents: dollars == null ? null : Math.round(dollars * 100) })
    .where(eq(people.id, personId));
  revalidatePath("/", "layout");
  return { ok: dollars == null ? "Cleared. Their position rates apply." : "Saved." };
}

/** An administrator setting someone's weekly hour limit (0–29) on their profile; empty uses the department default. */
export async function setHourLimit(_prev: { ok?: string; error?: string } | null, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requireRole("admin");
  const personId = id.parse(form.get("personId"));
  const raw = String(form.get("limit") ?? "");
  const limit = raw === "" ? null : z.coerce.number().int().min(0).max(29).safeParse(raw).data;
  if (limit === undefined) return { error: "Pick 0 to 29 hours." };
  const db = await getDb();
  await db.update(people).set({ weeklyHourLimit: limit }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}
