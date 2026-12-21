"use server";

import { departmentForNew, inDepartment, requireHere } from "@/lib/department";
import { and, desc, eq, inArray, isNotNull, isNull, lt, ne, notInArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { events, positions, shifts, showTypes } from "@/db/schema";
import {
  activeCallRules,
  eligibleByPosition,
  lateByPosition,
  onShowByPosition,
  getEvent,
  listPeople,
  weekHours,
  overHourLimit,
  listShowTypes,
  listShowTypesWithPositions,
  showFormats,
  showLevels,
} from "@/lib/data";
import { isStaffShiftType } from "@/lib/positions";
import { pickedFormat } from "@/lib/show-formats";
import { levelChange, levelsOf, pickedLevel, takenAway } from "@/lib/show-levels";
import { crewCallTimes, ruleCallTime } from "@/lib/call-rules";
import { hintsFrom, type NewGameHints } from "@/lib/new-game-hints";
import { audit } from "@/lib/audit";
import { canManageGames, canSchedule, deleteCheck, isAdmin, PermissionError, publishCheck, requireRole, viewer } from "@/lib/permissions";
import { notify } from "@/lib/notify";
import { checkSchedule } from "@/lib/schedule-check";
import { personLimit, weeklyLimits } from "@/lib/settings";
import { publishPosition } from "@/app/schedule/tools-actions";
import { hoursBetween, addDays, dayKey, formatDay, formatHours, formatTime, fromInputValue, toDate } from "@/lib/time";

import { optional, id, needGames, needSchedule, needShift, fields, positionName, NOT_RELEASED, OUT_OF_SCOPE } from "./shared";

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
    // Opponent and home or away as their own fields (Nov 27 list, Jake).
    opponent: z
      .string()
      .trim()
      .max(80)
      .optional()
      .transform((v) => v || null),
    homeAway: z
      .enum(["home", "away"])
      .optional()
      .catch(undefined)
      .transform((v) => v ?? null),
    callTime: z.string().min(1).transform(fromInputValue),
    startsAt: z.string().min(1).transform(fromInputValue),
    endsAt: z.string().min(1).transform(fromInputValue),
    notes: optional,
  })
  .refine((e) => e.callTime <= e.startsAt && e.startsAt < e.endsAt, {
    message: "Call time must be before the start, and the start before the end",
  });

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
    // Sport, venue and network on the game (fresh-eyes review, 2026-11-26), as Edit Game has them.
    venue: z.string().trim().max(120).optional().catch(undefined),
    outlet: z.string().trim().max(80).optional().catch(undefined),
    // Opponent and home or away (Nov 27 list, Jake).
    opponent: z.string().trim().max(80).optional().catch(undefined),
    homeAway: z.enum(["home", "away"]).optional().catch(undefined),
  })
  .transform((g) => {
    const times = (start: string, onAir: string | undefined, end: string) => {
      const callTime = `${g.day} ${start}:00`;
      // Times earlier than the call time are after midnight.
      const at = (t: string) => `${t < start ? addDays(g.day, 1) : g.day} ${t}:00`;
      const endsAt = end === start ? `${addDays(g.day, 1)} ${end}:00` : at(end);
      const startsAt = onAir ? at(onAir) : callTime;
      // hasOnAir: there's a game time to set call times from (Call Time Rules).
      return { callTime, startsAt: startsAt > endsAt ? callTime : startsAt, endsAt, hasOnAir: !!onAir && startsAt <= endsAt };
    };
    return {
      game: {
        title: g.title,
        showTypeId: g.showTypeId,
        notes: g.notes,
        venue: g.venue || null,
        outlet: g.outlet || null,
        opponent: g.opponent || null,
        homeAway: g.homeAway ?? null,
        ...times(g.start, g.onAir, g.end),
      },
      showTypeId2: g.showTypeId2 !== g.showTypeId ? g.showTypeId2 : undefined,
      times2: times(g.start2 ?? g.start, g.start2 ? g.onAir2 : g.onAir, g.end2 ?? g.end),
    };
  });

/**
 * Runs independent lookups and checks together instead of one after another. If more than one fails, the error
 * is the first one in the order given, so the person sees the same message as when they ran in a row.
 */
async function inParallel<T extends unknown[]>(...tasks: { [K in keyof T]: Promise<T[K]> }): Promise<T> {
  const settled = await Promise.allSettled(tasks);
  for (const r of settled) if (r.status === "rejected") throw r.reason;
  return settled.map((r) => (r as PromiseFulfilledResult<unknown>).value) as T;
}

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
  const crewPicks = [pickedPositions(form), ...(showTypeId2 ? [pickedPositions(form, "2")] : [])];
  // Save speed (Dec 21 2026, Jake): the checks and lookups below don't depend on each other, so they run together
  // (each one waited for the one before: about 25 database round trips in a row), and who's adding is looked up once.
  const [adder, rules, levels, [formats, typesWithSports], departmentId, staffTypes] = await inParallel(
    // Schedulers add trainings and clock-in shifts only (Dec 1 list); an administrator adds games (Nov 30 list, Jake).
    requireRole("scheduler"),
    // Call Time Rules (Jake, 2026-11-24): each position's call comes from the game time (on air), unless the
    // scheduler unchecked Use Call Time Rules for that crew. Positions no rule covers use the typed call time.
    activeCallRules(),
    // Show Levels (Jake, 2026-11-26): a linear crew's level is saved on the game.
    showLevels(),
    // Show Formats (Jake, 2026-11-26): a crew made as a smaller format keeps the format's name.
    Promise.all([showFormats(), listShowTypesWithPositions()]),
    // New games go in this department (the show type's, when it has one: migration 0056).
    departmentForNew(),
    listShowTypes(),
    // Nothing from another department (the show types and positions on the form).
    requireHere(showTypes, game.showTypeId, showTypeId2),
    requireHere(positions, ...crewPicks.flatMap((c) => c.map((p) => p.positionId))),
  );
  for (const t of [game.showTypeId, showTypeId2]) if (t && !canManageGames(adder, t)) throw new PermissionError(OUT_OF_SCOPE);
  if (!isAdmin(adder)) {
    const allowed = new Set(staffTypes.filter(isStaffShiftType).map((t) => t.id));
    if (![game.showTypeId, showTypeId2].every((id) => !id || allowed.has(id)))
      throw new Error("As Full-Time Staff, you can add trainings and Office Hours - CLOCK IN shifts only.");
  }
  const db = await getDb();
  const rulesOn = (suffix: string) => rules.length > 0 && form.get(`callRules${suffix}`) !== "0";
  const { hasOnAir, ...gameRow } = game;
  const crews = [
    {
      showTypeId: game.showTypeId,
      picked: crewPicks[0],
      times: { callTime: game.callTime, startsAt: game.startsAt, endsAt: game.endsAt },
      ruled: hasOnAir && rulesOn(""),
    },
  ];
  if (showTypeId2) {
    const { hasOnAir: hasOnAir2, ...t2 } = times2;
    crews.push({ showTypeId: showTypeId2, picked: crewPicks[1], times: t2, ruled: hasOnAir2 && rulesOn("2") });
  }
  // The sport picked for a show type with sports (Jake, 2026-10-29), saved on the game; a crew with none takes the other's.
  const sportOf = (key: string) =>
    String(form.get(key) ?? "")
      .trim()
      .slice(0, 40) || null;
  const sports = [sportOf("sport"), sportOf("sport2")];
  // Show Levels: the positions a level takes away come unchecked on the form, so the crew is whatever was checked.
  const levelOf = [pickedLevel(levels, crews[0].showTypeId, form.get("level")), pickedLevel(levels, crews[1]?.showTypeId, form.get("level2"))];
  const formatOf = crews.map((c, i) => {
    const hasSports = !!typesWithSports.find((t) => t.id === c.showTypeId)?.sports.length;
    const sport = sports[i] ?? sports[1 - i] ?? null;
    return pickedFormat(formats, c.showTypeId, sport, hasSports, form.get(i ? "format2" : "format"))?.name ?? null;
  });
  // Repeat (Jake, 2026-10-14, for weekly trainings): the same game on the picked weekdays through the last day.
  const days = repeatDaysFrom(form, dayKey(game.callTime));
  if ("error" in days) throw new Error(days.error);
  const shift = (ts: string, n: number) => `${addDays(ts.slice(0, 10), n)}${ts.slice(10)}`;
  const moved = (t: { callTime: string; startsAt: string; endsAt: string }, n: number) => ({
    callTime: shift(t.callTime, n),
    startsAt: shift(t.startsAt, n),
    endsAt: shift(t.endsAt, n),
  });
  // Work out every game and its shifts first, in memory. Saving then takes one statement per kind however many
  // days it repeats (a 60-day repeat used to be 120 statements in a row).
  // The call time the first crew's first game saved with, for the Activity log (it said the typed time even when a rule moved it).
  let firstCall: string | null = null;
  const planned = days.flatMap((offset) =>
    crews.map((crew, i) => {
      const sport = sports[i] ?? sports[1 - i] ?? null;
      const typed = moved(crew.times, offset);
      const calls = crew.ruled
        ? crewCallTimes(
            rules,
            { showTypeId: crew.showTypeId, sport, startsAt: typed.startsAt },
            crew.picked.map((p) => p.positionId),
            typed.callTime,
          )
        : null;
      // With the rules, the crew's call time is the earliest position's.
      const times = calls ? { ...typed, callTime: calls.callTime } : typed;
      if (firstCall == null) firstCall = times.callTime;
      const row = {
        ...gameRow,
        ...times,
        showTypeId: crew.showTypeId,
        departmentId,
        showLevel: levelOf[i],
        showFormat: formatOf[i],
        ...(sport ? { sport } : {}),
      };
      const shiftRows = crew.picked.flatMap((p) =>
        Array.from({ length: p.count }, () => ({
          positionId: p.positionId,
          startsAt: calls ? calls.startOf(p.positionId) : times.callTime,
          endsAt: times.endsAt,
        })),
      );
      return { row, shiftRows, crewIndex: i, offset };
    }),
  );
  // All games, crews and shifts are saved together, or none are.
  const ids = await db.transaction(async (tx) => {
    const inserted: { id: number }[] = await tx
      .insert(events)
      .values(planned.map((p) => ({ ...p.row, groupId: null })))
      .returning({ id: events.id });
    // The statement returns ids in the order given; put them back in that order if it ever doesn't.
    const ids = inserted.map((r) => r.id).sort((a, b) => a - b);
    // Two crews on one game are linked by groupId, the first crew's game first.
    if (crews.length > 1) {
      const firsts = planned.flatMap((p, n) => (p.crewIndex === 0 ? [{ n, id: ids[n] }] : []));
      for (const { n, id: first } of firsts)
        await tx
          .update(events)
          .set({ groupId: first })
          .where(inArray(events.id, ids.slice(n, n + crews.length)));
    }
    const allShifts = planned.flatMap((p, n) => p.shiftRows.map((r) => ({ ...r, eventId: ids[n] })));
    if (allShifts.length) await tx.insert(shifts).values(allShifts);
    return ids;
  });
  await audit(
    "game.created",
    `Added ${game.title}, ${formatDay(firstCall ?? game.callTime)} ${formatTime(firstCall ?? game.callTime)}${crews.length > 1 ? " (two crews)" : ""}${
      days.length > 1 ? `, repeating ${days.length} times through ${formatDay(shift(game.callTime, days[days.length - 1]))}` : ""
    }.`,
    { eventId: ids[0] },
    // Who added it is already known; the log doesn't look them up again.
    adder,
  );
  revalidatePath("/", "layout");
  // From the schedule's + (Jake, 2026-10-14) the scheduler stays on the schedule.
  if (form.get("stay")) return;
  // The game page says it was saved as a draft (Nov 27 list, Jake).
  redirect(`/events/${ids[0]}?saved=draft`);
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
  const { title, sport, venue, outlet, opponent, homeAway, notes, callTime, startsAt, endsAt } = data;
  // Moving the game time moves calls set by the Call Time Rules with it (Jake, 2026-11-24).
  const rules = before && before.startsAt !== startsAt ? await activeCallRules() : [];
  await db.transaction(async (tx) => {
    // A new show type starts with no Show Level or Show Format: their positions were the old show type's.
    await tx
      .update(events)
      .set({ ...data, ...(before && data.showTypeId !== before.showTypeId ? { showLevel: null, showFormat: null } : {}) })
      .where(eq(events.id, eventId));
    const shared = { title, sport, venue, outlet, opponent, homeAway, notes };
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
      // A shift still at its rule's call for the old game time gets the rule's call for the new one.
      const ruled: number[] = [];
      if (rules.length) {
        const showTypeOf = new Map([[eventId, { before: before.showTypeId, after: data.showTypeId }]]);
        for (const e of others) showTypeOf.set(e.id, { before: e.showTypeId, after: e.showTypeId });
        const rows = await tx
          .select({ id: shifts.id, eventId: shifts.eventId, positionId: shifts.positionId, startsAt: shifts.startsAt })
          .from(shifts)
          .where(inArray(shifts.eventId, crewIds));
        for (const r of rows) {
          const show = showTypeOf.get(r.eventId);
          const was = ruleCallTime(rules, { showTypeId: show?.before ?? null, sport: before.sport, startsAt: before.startsAt }, r.positionId);
          if (was !== r.startsAt) continue;
          const next = ruleCallTime(rules, { showTypeId: show?.after ?? null, sport: sport ?? null, startsAt }, r.positionId);
          if (!next) continue;
          ruled.push(r.id);
          if (next !== r.startsAt) await tx.update(shifts).set({ startsAt: next, seenAt: null }).where(eq(shifts.id, r.id));
        }
      }
      await tx
        .update(shifts)
        .set({ startsAt: callTime })
        .where(and(inArray(shifts.eventId, crewIds), eq(shifts.startsAt, before.callTime), ruled.length ? notInArray(shifts.id, ruled) : undefined));
      await tx
        .update(shifts)
        .set({ endsAt })
        .where(and(inArray(shifts.eventId, crewIds), eq(shifts.endsAt, before.endsAt)));
      // The call time wasn't changed by hand but the rules moved shifts: each crew's call is its earliest shift's.
      if (ruled.length && callTime === before.callTime)
        for (const crewId of crewIds) {
          const starts = await tx.select({ startsAt: shifts.startsAt }).from(shifts).where(eq(shifts.eventId, crewId));
          const first = starts.map((r) => r.startsAt).sort()[0];
          if (first && first <= startsAt) await tx.update(events).set({ callTime: first }).where(eq(events.id, crewId));
        }
    }
  });
  const moved = before && (before.callTime !== callTime || before.endsAt !== endsAt);
  await audit("game.updated", `Edited ${title}${moved ? `: now ${formatDay(callTime)} ${formatTime(callTime)} – ${formatTime(endsAt)}` : ""}.`, {
    eventId,
  });
  // Editing a published game (Dec 1 list, Jake): the crew hears about it, and the schedule is checked again.
  const changedPlace = !!before && (before.venue !== venue || before.opponent !== opponent || before.title !== title);
  let told = 0;
  let problems = 0;
  if (moved || changedPlace) {
    const group = before?.groupId ?? eventId;
    const crewEvents = await db
      .select({ id: events.id })
      .from(events)
      .where(or(eq(events.id, eventId), eq(events.groupId, group), eq(events.id, group)));
    const crewed = await db
      .select({ personId: shifts.personId, positionId: shifts.positionId, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
      .from(shifts)
      .where(
        and(
          inArray(
            shifts.eventId,
            crewEvents.map((e) => e.id),
          ),
          isNotNull(shifts.publishedAt),
          isNotNull(shifts.personId),
        ),
      );
    if (crewed.length) {
      const byPerson = new Map<number, typeof crewed>();
      for (const r of crewed) byPerson.set(r.personId!, [...(byPerson.get(r.personId!) ?? []), r]);
      const when = `${formatDay(callTime)}, ${formatTime(callTime)} – ${formatTime(endsAt)}${venue ? ` at ${venue}` : ""}`;
      for (const [personId] of byPerson) {
        await notify(personId, "changed", { subject: "A game you're scheduled for changed", text: `${title}: now ${when}.` });
        told++;
      }
      const day = dayKey(callTime);
      const { issues } = await checkSchedule(day, addDays(day, 1));
      const ids = new Set(crewEvents.map((e) => e.id));
      problems = issues.filter((i) => i.eventId != null && ids.has(i.eventId)).length;
    }
  }
  revalidatePath("/", "layout");
  redirect(`/events/${eventId}${told ? `?saved=changed&told=${told}&issues=${problems}` : ""}`);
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
  // Schedulers delete only the trainings they oversee (Nov 27 list, Jake).
  if (!(await deleteCheck(await viewer()))(event?.showTypeId ?? null))
    throw new Error("As Full-Time Staff, you can delete only the trainings and clock-in shifts you oversee.");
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

/** A position's call on a game from the Call Time Rules; null when no rule fits or the game has no game time (on air). */
async function ruleStart(event: { showTypeId: number | null; sport: string | null; callTime: string; startsAt: string }, positionId: number) {
  if (event.startsAt === event.callTime) return null;
  return ruleCallTime(await activeCallRules(), event, positionId);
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
  const startsAt = (await ruleStart(event, positionId)) ?? event.callTime;
  await db.insert(shifts).values({ eventId, positionId, startsAt, endsAt: event.endsAt });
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
  // A position new to the game starts at its Call Time Rules call, when one fits (Jake, 2026-11-24).
  const startsAt = base?.startsAt ?? (await ruleStart(event, positionId)) ?? event.callTime;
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
  const [v, event] = await Promise.all([viewer(), getEvent(id.parse(form.get("eventId")))]);
  const mayPublish = !!event && (await publishCheck(v))(event.showTypeId, id.parse(form.get("positionId")));
  if (publish && !mayPublish) return { error: "Only administrators can publish games. Use Update to save the crew." };
  // The picker refreshes the page itself once it has closed (Dec 1 list, Jake: Select Crew got stuck on Saving). Answering
  // before the whole schedule is drawn again is what lets the dialog close right away.
  const saved = await applyCrew(form, { revalidate: false });
  if (!saved) return { error: "That game is gone. Go back and refresh." };
  if ("error" in saved) return { error: saved.error };
  if (!publish)
    return { ok: mayPublish ? "Updated. Publish when you're ready to notify them." : "Updated. An administrator will publish it and notify them." };
  const quiet = form.get("notify") === "off";
  const r = await publishPosition(saved.eventId, saved.positionId, { revalidate: false, notify: !quiet });
  if (!r.shifts) return { ok: "Updated. Everything here was already published." };
  if (quiet) return { ok: "Published without notifying anyone." };
  const told = r.people + r.openNotified;
  return { ok: `Published. ${told} ${told === 1 ? "person was" : "people were"} notified.` };
}

// Scheduled people go straight on as confirmed; there's no confirm step (Jake, 2026-10-13).
async function applyCrew(
  form: FormData,
  opts: { revalidate?: boolean } = {},
): Promise<{ eventId: number; positionId: number } | { error: string } | null> {
  const eventId = id.parse(form.get("eventId"));
  const positionId = id.parse(form.get("positionId"));
  await Promise.all([requireHere(events, eventId), requireHere(positions, positionId)]);
  const selected = [...new Set(form.getAll("personIds").map((v) => id.parse(v)))];

  const event = await getEvent(eventId);
  if (!event) return null;
  await needSchedule(event.showTypeId, positionId);
  // Only people the picker would have offered can be put on the position.
  // The three lookups run together instead of one after another (Nov 30 list, Jake: saving a crew was slow).
  const [offeredAll, lateAll, onShowAll] = await Promise.all([eligibleByPosition(event), lateByPosition(event), onShowByPosition(event)]);
  const offered = offeredAll[positionId] ?? [];
  // People free within an hour after call time can be added too, called in when they're free (Jake, 2026-10-14).
  const late = new Map((lateAll[positionId] ?? []).map((p) => [p.id, p.freeAt]));
  // People on another position on this game can be moved here; their other spot opens up (Jake, 2026-10-14).
  const onShow = new Map((onShowAll[positionId] ?? []).map((p) => [p.id, p]));
  const allowed = new Set([...offered.map((p) => p.id), ...late.keys(), ...onShow.keys()]);
  const wanted = selected.filter((p) => allowed.has(p));

  const db = await getDb();
  const current = event.shifts.filter((s) => s.positionId === positionId);
  // Weekly hour limits are enforced here, not just flagged in the picker (Nov 30 list, Jake): nobody new goes on a
  // shift that would put them over their limit that week, unless limits are off for those dates (Admin settings).
  const newcomers = wanted.filter((p) => !current.some((s) => s.personId === p));
  if (newcomers.length) {
    const [limits, roster, week] = await Promise.all([weeklyLimits(), listPeople(), weekHours(newcomers, dayKey(event.callTime))]);
    const length = hoursBetween(event.callTime, event.endsAt);
    const over = newcomers.flatMap((pid) => {
      const p = roster.find((x) => x.id === pid);
      const limit = p ? personLimit(p, limits, dayKey(event.callTime)) : null;
      return p && limit != null && (week.get(pid) ?? 0) - (onShow.has(pid) ? length : 0) + length > limit + 1e-9
        ? [`${p.name} (${formatHours(week.get(pid) ?? 0)} of ${limit} hrs)`]
        : [];
    });
    if (over.length)
      return {
        error: `Not saved. This shift would put ${over.join(", ")} over their weekly hour limit. Pick someone else, or turn limits off for these dates in Admin settings.`,
      };
  }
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

  if (opts.revalidate !== false) revalidatePath("/", "layout");
  return { eventId, positionId };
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
  // Longer hours can't put someone over their weekly limit (Dec 7 list, Jake).
  const [before] = await db.select().from(shifts).where(eq(shifts.id, shiftId));
  if (before?.personId && before.status !== "declined") {
    const over = await overHourLimit([{ personId: before.personId, startsAt, endsAt, was: { startsAt: before.startsAt, endsAt: before.endsAt } }]);
    if (over.length) throw new Error(`Not saved. That would put ${over.join(", ")} over their weekly hour limit.`);
  }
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

/** Past games a crew can be copied from: the same sport (or show type, with no sport), newest first. */
export async function crewSources(
  eventId: number,
): Promise<{ error?: string; games?: { id: number; title: string; callTime: string; crew: number }[] }> {
  await requireRole("scheduler");
  await requireHere(events, eventId);
  const event = await getEvent(eventId);
  if (!event) return { error: "That game is gone. Go back and refresh." };
  const db = await getDb();
  const rows = await db
    .select({ id: events.id, title: events.title, callTime: events.callTime })
    .from(events)
    .where(
      and(
        await inDepartment(events.departmentId),
        ne(events.id, eventId),
        lt(events.callTime, event.callTime),
        event.sport ? eq(events.sport, event.sport) : event.showTypeId ? eq(events.showTypeId, event.showTypeId) : undefined,
        event.showTypeId ? eq(events.showTypeId, event.showTypeId) : undefined,
      ),
    )
    .orderBy(desc(events.callTime))
    .limit(12);
  if (!rows.length) return { games: [] };
  const crew = await db
    .select({ eventId: shifts.eventId, personId: shifts.personId })
    .from(shifts)
    .where(
      and(
        inArray(
          shifts.eventId,
          rows.map((r) => r.id),
        ),
        eq(shifts.status, "confirmed"),
      ),
    );
  return {
    games: rows
      .map((r) => ({ ...r, crew: crew.filter((c) => c.eventId === r.id && c.personId).length }))
      .filter((r) => r.crew > 0)
      .slice(0, 8),
  };
}

/**
 * Use Crew From (Jake, 2026-11-17): fills this game's empty spots with the people who worked the same positions on
 * another game. Only people the crew picker would offer (qualified, free, under their hour limit) and only
 * positions this person schedules. Nobody already on the game moves, and nothing is published.
 */
export async function copyCrewFrom(eventId: number, fromEventId: number): Promise<{ error?: string; ok?: string }> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  await requireHere(events, fromEventId);
  const [event, from] = await Promise.all([getEvent(eventId), getEvent(fromEventId)]);
  if (!event || !from) return { error: "That game is gone. Go back and refresh." };
  const eligible = await eligibleByPosition(event);
  const onGame = new Set(event.shifts.map((s) => s.personId).filter((p): p is number => !!p));
  const fills: { shiftId: number; personId: number; name: string; add: { personId: number; startsAt: string; endsAt: string } }[] = [];
  const notFree: string[] = [];
  for (const positionId of [...new Set(event.shifts.map((s) => s.positionId))]) {
    if (!canSchedule(v, event.showTypeId, positionId)) continue;
    const spots = event.shifts.filter((s) => s.positionId === positionId && !s.personId && !s.pickup);
    if (!spots.length) continue;
    const offered = new Map((eligible[positionId] ?? []).map((p) => [p.id, p.name]));
    for (const s of from.shifts.filter((s) => s.positionId === positionId && s.personId && s.status === "confirmed")) {
      if (!spots.length) break;
      const pid = s.personId!;
      if (onGame.has(pid)) continue;
      if (!offered.has(pid)) {
        notFree.push(s.personName ?? `#${pid}`);
        continue;
      }
      // Weekly hour limits hold when a crew is copied too (Dec 7 list, Jake).
      const spot = spots[0];
      if ((await overHourLimit([...fills.map((f) => f.add), { personId: pid, startsAt: spot.startsAt, endsAt: spot.endsAt }])).length) {
        notFree.push(s.personName ?? `#${pid}`);
        continue;
      }
      const taken = spots.shift()!;
      fills.push({
        shiftId: taken.id,
        personId: pid,
        name: offered.get(pid)!,
        add: { personId: pid, startsAt: taken.startsAt, endsAt: taken.endsAt },
      });
      onGame.add(pid);
    }
  }
  if (!fills.length)
    return {
      error: notFree.length
        ? `No one could be added. ${[...new Set(notFree)].join(", ")} ${notFree.length === 1 ? "isn't" : "aren't"} free, qualified, or under their weekly hour limit for this game.`
        : "There were no empty spots that game's crew could fill.",
    };
  const db = await getDb();
  await db.transaction(async (tx) => {
    for (const f of fills)
      await tx
        .update(shifts)
        .set({ personId: f.personId, status: "confirmed", seenAt: null, publishedAt: null, ...NOT_RELEASED })
        .where(and(eq(shifts.id, f.shiftId), isNull(shifts.personId)));
  });
  await audit("crew.copied", `${event.title}: used the crew from ${from.title} (added ${fills.map((f) => f.name).join(", ")}).`, { eventId });
  revalidatePath("/", "layout");
  const skipped = [...new Set(notFree)];
  return {
    ok: `Added ${fills.length} ${fills.length === 1 ? "person" : "people"} from ${from.title}.${
      skipped.length ? ` Left out because they aren't free, qualified, or under their hour limit: ${skipped.join(", ")}.` : ""
    } Check the crew, then publish when you're ready.`,
  };
}

/** The Call Time Rules for the New Game form, so it shows the call times the game will get (Jake, 2026-11-24). */
/** Show Formats for New Game's format picker (Jake, 2026-11-26): PCR-C and the like. */
export async function newGameShowFormats() {
  await requireRole("scheduler");
  return showFormats();
}

/** Show Levels for New Game's level picker (Jake, 2026-11-26). */
export async function newGameShowLevels() {
  await requireRole("scheduler");
  return showLevels();
}

/**
 * Changes a crew's Show Level on the game page (Jake, 2026-11-26). Positions the new level takes away come off,
 * and ones the old level took away come back with the show type's usual count. When someone is on a spot that
 * would come off, nothing changes and the scheduler is told who to unassign first.
 */
export async function setShowLevel(eventId: number, level: number): Promise<{ error?: string; ok?: string }> {
  const event = await getEvent(id.parse(eventId));
  if (!event) return { error: "That game is gone. Refresh the page." };
  await needGames(event.showTypeId);
  const levels = await showLevels();
  const next = pickedLevel(levels, event.showTypeId, level);
  if (next == null) return { error: levelsOf(levels, event.showTypeId) ? "Pick one of the levels." : "This show type has no levels." };
  if (next === event.showLevel) return { ok: `Already Level ${next}.` };
  // The usual positions: the game's sport's, when its show type has sports, else the show type's.
  const type = (await listShowTypesWithPositions()).find((t) => t.id === event.showTypeId);
  const sport = type?.sports.find((x) => x.name.toLowerCase() === (event.sport ?? "").toLowerCase());
  const usual = (sport?.positions ?? type?.positions ?? []).map((p) => ({ positionId: p.positionId, count: p.count }));
  const change = levelChange(event.shifts, usual, takenAway(levels, event.showTypeId, event.showLevel), takenAway(levels, event.showTypeId, next));
  if (change.blocked.length)
    return {
      error: `Level ${next} takes away ${[...new Set(change.blocked.map((b) => b.positionName))].join(", ")}. Unassign ${change.blocked
        .map((b) => `${b.personName} (${b.positionName})`)
        .join(", ")} first, then change the level.`,
    };
  const db = await getDb();
  const starts = new Map<number, string>();
  for (const a of change.add) starts.set(a.positionId, (await ruleStart(event, a.positionId)) ?? event.callTime);
  await db.transaction(async (tx) => {
    if (change.remove.length) await tx.delete(shifts).where(inArray(shifts.id, change.remove));
    const added = change.add.flatMap((a) =>
      Array.from({ length: a.count }, () => ({
        eventId: event.id,
        positionId: a.positionId,
        startsAt: starts.get(a.positionId)!,
        endsAt: event.endsAt,
      })),
    );
    if (added.length) await tx.insert(shifts).values(added);
    await tx.update(events).set({ showLevel: next }).where(eq(events.id, event.id));
  });
  const removedNames = [...new Set(event.shifts.filter((s) => change.remove.includes(s.id)).map((s) => s.positionName))];
  await audit(
    "game.level",
    `Made ${event.title} Level ${next}${removedNames.length ? `, taking away ${removedNames.join(", ")}` : ""}${
      change.add.length
        ? `${removedNames.length ? " and" : ","} adding back ${change.add.length} ${change.add.length === 1 ? "position" : "positions"}`
        : ""
    }.`,
    { eventId: event.groupId ?? event.id },
  );
  revalidatePath("/", "layout");
  return { ok: `Now Level ${next}.` };
}

/**
 * Everything New Game looks up, in one trip (Dec 1 list, Jake: picking a sport was slow). Four separate server
 * actions ran one behind another, each checking the sign-in again; this runs the lookups side by side.
 */
export async function newGameLookups() {
  await requireRole("scheduler");
  const [levels, formats, rules, hints] = await Promise.all([showLevels(), showFormats(), activeCallRules(), newGameHints()]);
  return { levels, formats, rules, hints };
}

export async function newGameCallRules() {
  await requireRole("scheduler");
  return activeCallRules();
}

/**
 * For New Game (fresh-eyes review, Jake 2026-11-26): the times, venue and network of the last games of each sport and
 * show type, and the venues, networks and sports used before, so the form starts from them.
 */
export async function newGameHints(): Promise<NewGameHints> {
  await requireRole("scheduler");
  const db = await getDb();
  const rows = await db
    .select({
      showTypeId: events.showTypeId,
      sport: events.sport,
      venue: events.venue,
      outlet: events.outlet,
      opponent: events.opponent,
      callTime: events.callTime,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
    })
    .from(events)
    .where(await inDepartment(events.departmentId))
    .orderBy(desc(events.callTime))
    .limit(1000);
  return hintsFrom(rows);
}
