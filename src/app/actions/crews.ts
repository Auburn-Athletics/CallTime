"use server";

import { and, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { events, savedCrews, savedCrewSlots, shifts } from "@/db/schema";
import { departmentForNew, inDepartment, requireHere } from "@/lib/department";
import { eligibleByPosition, getEvent, overHourLimit, weekHours, type EventWithShifts } from "@/lib/data";
import { audit } from "@/lib/audit";
import { canManageGames, canSchedule, isAdmin, requireRole, type Viewer } from "@/lib/permissions";
import { addMinutes, dayKey, formatHours, fromInputValue, instantOf } from "@/lib/time";
import { NOT_RELEASED } from "./shared";

type Result = { error?: string; ok?: string };

/** One person for one spot, as shown to the scheduler before anything is saved. */
export type Suggestion = { shiftId: number; positionName: string; personId: number; name: string; reason: string };

const openSpots = (event: EventWithShifts, v: Viewer | null, positionId: number) =>
  event.shifts.filter((s) => s.positionId === positionId && !s.personId && !s.pickup && canSchedule(v, event.showTypeId, positionId));

/**
 * Places people into this game's empty spots without moving anyone already on it. `wants` is in priority order. Only people
 * the crew picker would offer (qualified, free) and only while they stay under their weekly hour limit. Nothing is published.
 */
async function planFills(event: EventWithShifts, v: Viewer | null, wants: { positionId: number; personId: number }[]) {
  const eligible = await eligibleByPosition(event);
  const onGame = new Set(event.shifts.map((s) => s.personId).filter((p): p is number => !!p));
  const fills: { shiftId: number; personId: number; name: string; add: { personId: number; startsAt: string; endsAt: string } }[] = [];
  const left: number[] = [];
  const spots = new Map<number, ReturnType<typeof openSpots>>();
  for (const w of wants) {
    if (!spots.has(w.positionId)) spots.set(w.positionId, openSpots(event, v, w.positionId));
    const list = spots.get(w.positionId)!;
    if (!list.length || onGame.has(w.personId)) continue;
    const offered = (eligible[w.positionId] ?? []).find((p) => p.id === w.personId);
    const spot = list[0];
    if (
      !offered ||
      (await overHourLimit([...fills.map((f) => f.add), { personId: w.personId, startsAt: spot.startsAt, endsAt: spot.endsAt }])).length
    ) {
      left.push(w.personId);
      continue;
    }
    list.shift();
    onGame.add(w.personId);
    fills.push({
      shiftId: spot.id,
      personId: w.personId,
      name: offered.name,
      add: { personId: w.personId, startsAt: spot.startsAt, endsAt: spot.endsAt },
    });
  }
  return { fills, left };
}

async function commitFills(fills: { shiftId: number; personId: number }[]) {
  const db = await getDb();
  await db.transaction(async (tx) => {
    for (const f of fills)
      await tx
        .update(shifts)
        .set({ personId: f.personId, status: "confirmed", seenAt: null, publishedAt: null, ...NOT_RELEASED })
        .where(and(eq(shifts.id, f.shiftId), isNull(shifts.personId)));
  });
}

/* ---------- Saved Crews ---------- */

export type SavedCrewRow = { id: number; name: string; people: number; mine: boolean };

/** Saved crews that fit this game: the same sport, or the same show type when the game has no sport. */
export async function savedCrewList(eventId: number): Promise<SavedCrewRow[]> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  const event = await getEvent(eventId);
  if (!event) return [];
  const db = await getDb();
  const rows = await db
    .select()
    .from(savedCrews)
    .where(
      and(
        await inDepartment(savedCrews.departmentId),
        event.showTypeId ? eq(savedCrews.showTypeId, event.showTypeId) : undefined,
        event.sport ? eq(savedCrews.sport, event.sport) : undefined,
      ),
    )
    .orderBy(desc(savedCrews.createdAt));
  if (!rows.length) return [];
  const slots = await db
    .select({ crewId: savedCrewSlots.crewId })
    .from(savedCrewSlots)
    .where(
      inArray(
        savedCrewSlots.crewId,
        rows.map((r) => r.id),
      ),
    );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    people: slots.filter((s) => s.crewId === r.id).length,
    mine: r.createdById === v.id || isAdmin(v),
  }));
}

/** Save This Crew: remembers who is on this game, by position, for the next game of the same sport. */
export async function saveCrewAs(eventId: number, name: string): Promise<Result> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  const event = await getEvent(eventId);
  if (!event) return { error: "That game is gone. Go back and refresh." };
  const title = name.trim().slice(0, 80);
  if (!title) return { error: "Give the crew a name, like Saturday Home Football." };
  const slots = event.shifts.filter((s) => s.personId && s.status !== "declined" && canSchedule(v, event.showTypeId, s.positionId));
  if (!slots.length) return { error: "Nobody on this game is in your positions yet, so there's no crew to save." };
  const db = await getDb();
  const departmentId = await departmentForNew();
  await db.transaction(async (tx) => {
    const [crew] = await tx
      .insert(savedCrews)
      .values({ departmentId, name: title, sport: event.sport ?? "", showTypeId: event.showTypeId, createdById: v.id })
      .returning();
    const seen = new Set<string>();
    const rows = slots.flatMap((s) => {
      const key = `${s.positionId}|${s.personId}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ crewId: crew.id, positionId: s.positionId, personId: s.personId! }];
    });
    await tx.insert(savedCrewSlots).values(rows);
  });
  await audit("crew.saved", `Saved the crew "${title}" from ${event.title}.`, { eventId });
  return { ok: `Saved "${title}". Use it from Use Crew From on any game of the same kind.` };
}

/** Fills this game's empty spots from a saved crew. Same rules as Use Crew From. */
export async function applySavedCrew(eventId: number, crewId: number): Promise<Result> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  await requireHere(savedCrews, crewId);
  const event = await getEvent(eventId);
  if (!event) return { error: "That game is gone. Go back and refresh." };
  const db = await getDb();
  const [crew] = await db.select().from(savedCrews).where(eq(savedCrews.id, crewId));
  if (!crew) return { error: "That saved crew is gone." };
  const slots = await db.select().from(savedCrewSlots).where(eq(savedCrewSlots.crewId, crewId));
  const { fills, left } = await planFills(event, v, slots);
  if (!fills.length)
    return {
      error: "No one could be added. The saved crew's people aren't free, qualified, or under their weekly hour limit, or there are no empty spots.",
    };
  await commitFills(fills);
  await audit("crew.copied", `${event.title}: used the saved crew "${crew.name}" (added ${fills.map((f) => f.name).join(", ")}).`, { eventId });
  revalidatePath("/", "layout");
  return {
    ok: `Added ${fills.length} ${fills.length === 1 ? "person" : "people"} from "${crew.name}".${
      left.length ? ` ${left.length} more couldn't be added (busy, not qualified, or over their hour limit).` : ""
    } Check the crew, then publish when you're ready.`,
  };
}

export async function deleteSavedCrew(crewId: number): Promise<Result> {
  const v = await requireRole("scheduler");
  await requireHere(savedCrews, crewId);
  const db = await getDb();
  const [crew] = await db.select().from(savedCrews).where(eq(savedCrews.id, crewId));
  if (!crew) return { ok: "Already gone." };
  if (!isAdmin(v) && crew.createdById !== v.id) return { error: "Only the person who saved a crew, or an administrator, can delete it." };
  await db.delete(savedCrews).where(eq(savedCrews.id, crewId));
  await audit("crew.saved_deleted", `Deleted the saved crew "${crew.name}".`);
  return { ok: `Deleted "${crew.name}".` };
}

/* ---------- Suggested crew ---------- */

/**
 * Suggested Crew: for each empty spot this person schedules, the best free, qualified person. Best means most times worked in
 * this position on this kind of show, then fewest hours already that week. Nobody is placed until the scheduler accepts.
 */
export async function suggestCrew(eventId: number): Promise<{ error?: string; suggestions?: Suggestion[]; unfilled?: string[] }> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  const event = await getEvent(eventId);
  if (!event) return { error: "That game is gone. Go back and refresh." };
  const eligible = await eligibleByPosition(event);
  const db = await getDb();
  const onGame = new Set(event.shifts.map((s) => s.personId).filter((p): p is number => !!p));
  const taken: { personId: number; startsAt: string; endsAt: string }[] = [];
  const suggestions: Suggestion[] = [];
  const unfilled: string[] = [];
  const day = dayKey(event.callTime);
  for (const positionId of [...new Set(event.shifts.map((s) => s.positionId))]) {
    const spots = openSpots(event, v, positionId);
    if (!spots.length) continue;
    const pool = (eligible[positionId] ?? []).filter((p) => !onGame.has(p.id));
    const ids = pool.map((p) => p.id);
    const past = ids.length
      ? await db
          .select({ personId: shifts.personId })
          .from(shifts)
          .innerJoin(events, eq(events.id, shifts.eventId))
          .where(
            and(
              inArray(shifts.personId, ids),
              eq(shifts.positionId, positionId),
              eq(shifts.status, "confirmed"),
              lt(shifts.startsAt, event.callTime),
              event.showTypeId ? eq(events.showTypeId, event.showTypeId) : undefined,
            ),
          )
      : [];
    const worked = new Map<number, number>();
    for (const r of past) worked.set(r.personId!, (worked.get(r.personId!) ?? 0) + 1);
    const hours = await weekHours(ids, day);
    const ranked = [...pool].sort(
      (a, b) => (worked.get(b.id) ?? 0) - (worked.get(a.id) ?? 0) || (hours.get(a.id) ?? 0) - (hours.get(b.id) ?? 0) || a.name.localeCompare(b.name),
    );
    const name = spots[0] ? event.shifts.find((s) => s.positionId === positionId)!.positionName : "";
    for (const spot of spots) {
      let picked: (typeof ranked)[number] | undefined;
      for (const p of ranked) {
        if (onGame.has(p.id)) continue;
        if ((await overHourLimit([...taken, { personId: p.id, startsAt: spot.startsAt, endsAt: spot.endsAt }])).length) continue;
        picked = p;
        break;
      }
      if (!picked) {
        unfilled.push(name);
        continue;
      }
      onGame.add(picked.id);
      taken.push({ personId: picked.id, startsAt: spot.startsAt, endsAt: spot.endsAt });
      const n = worked.get(picked.id) ?? 0;
      suggestions.push({
        shiftId: spot.id,
        positionName: name,
        personId: picked.id,
        name: picked.name,
        reason: `${n ? `Worked ${name} ${n} ${n === 1 ? "time" : "times"} before` : `Qualified, hasn't worked ${name} yet`} · ${formatHours(hours.get(picked.id) ?? 0)} hrs scheduled that week`,
      });
    }
  }
  return { suggestions, unfilled: [...new Set(unfilled)] };
}

/** Adds the suggestions the scheduler kept. Each one is checked again, since the crew may have changed since it was shown. */
export async function applySuggestedCrew(eventId: number, picks: { shiftId: number; personId: number }[]): Promise<Result> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  const event = await getEvent(eventId);
  if (!event) return { error: "That game is gone. Go back and refresh." };
  const eligible = await eligibleByPosition(event);
  const onGame = new Set(event.shifts.map((s) => s.personId).filter((p): p is number => !!p));
  const fills: { shiftId: number; personId: number; name: string }[] = [];
  const adds: { personId: number; startsAt: string; endsAt: string }[] = [];
  const skipped: string[] = [];
  for (const p of picks) {
    const spot = event.shifts.find((s) => s.id === p.shiftId);
    if (!spot || spot.personId || spot.pickup || !canSchedule(v, event.showTypeId, spot.positionId)) continue;
    const who = (eligible[spot.positionId] ?? []).find((e) => e.id === p.personId);
    if (!who || onGame.has(who.id) || (await overHourLimit([...adds, { personId: who.id, startsAt: spot.startsAt, endsAt: spot.endsAt }])).length) {
      skipped.push(who?.name ?? `#${p.personId}`);
      continue;
    }
    onGame.add(who.id);
    adds.push({ personId: who.id, startsAt: spot.startsAt, endsAt: spot.endsAt });
    fills.push({ shiftId: spot.id, personId: who.id, name: who.name });
  }
  if (!fills.length) return { error: "Nobody could be added. The crew changed or those people are no longer free, so ask for suggestions again." };
  await commitFills(fills);
  await audit("crew.suggested", `${event.title}: added the suggested crew (${fills.map((f) => f.name).join(", ")}).`, { eventId });
  revalidatePath("/", "layout");
  return {
    ok: `Added ${fills.length} ${fills.length === 1 ? "person" : "people"}.${skipped.length ? ` Left out because things changed: ${skipped.join(", ")}.` : ""} Nothing is published yet.`,
  };
}

/* ---------- Change times for a whole game ---------- */

/**
 * Change Times for the Whole Game: moves the game, its call time and every shift (all crews of the game) by the same
 * amount, so relative call times stay the same. People move with their shifts; anyone who would go over their weekly hour
 * limit stops the change, and everyone moved is un-published so they get the new times when it's published again.
 */
export async function shiftWholeGame(eventId: number, newStart: string): Promise<Result> {
  const v = await requireRole("scheduler");
  await requireHere(events, eventId);
  const db = await getDb();
  const [base] = await db.select().from(events).where(eq(events.id, eventId));
  if (!base) return { error: "That game is gone. Go back and refresh." };
  if (!newStart) return { error: "Pick the new start time." };
  const delta = Math.round((instantOf(fromInputValue(newStart)) - instantOf(base.startsAt)) / 60000);
  if (!Number.isFinite(delta) || delta === 0) return { error: "That's the time it already has." };
  if (Math.abs(delta) > 14 * 24 * 60) return { error: "That's more than two weeks away. Use Edit Game to move a game that far." };
  const groupId = base.groupId ?? base.id;
  const crews = await db
    .select()
    .from(events)
    .where(and(await inDepartment(events.departmentId), or(eq(events.id, groupId), eq(events.groupId, groupId), eq(events.id, eventId))));
  if (crews.some((c) => !canManageGames(v, c.showTypeId)))
    return { error: "One of this game's crews is outside your Full-Time Staff permissions. Ask an administrator to change the times." };
  const rows = await db
    .select()
    .from(shifts)
    .where(
      inArray(
        shifts.eventId,
        crews.map((c) => c.id),
      ),
    );
  const moved = rows.map((s) => ({ ...s, newStart: addMinutes(s.startsAt, delta), newEnd: addMinutes(s.endsAt, delta) }));
  const over = await overHourLimit(
    moved
      .filter((s) => s.personId && s.status !== "declined")
      .map((s) => ({ personId: s.personId!, startsAt: s.newStart, endsAt: s.newEnd, was: { startsAt: s.startsAt, endsAt: s.endsAt } })),
  );
  if (over.length) return { error: `Not changed. That would put ${over.join(", ")} over their weekly hour limit.` };
  await db.transaction(async (tx) => {
    for (const c of crews)
      await tx
        .update(events)
        .set({ callTime: addMinutes(c.callTime, delta), startsAt: addMinutes(c.startsAt, delta), endsAt: addMinutes(c.endsAt, delta) })
        .where(eq(events.id, c.id));
    for (const s of moved)
      await tx.update(shifts).set({ startsAt: s.newStart, endsAt: s.newEnd, seenAt: null, publishedAt: null }).where(eq(shifts.id, s.id));
  });
  const hrs = Math.abs(delta) / 60;
  await audit(
    "game.times",
    `${base.title}: moved the whole game ${delta > 0 ? "later" : "earlier"} by ${formatHours(hrs)} hr${hrs === 1 ? "" : "s"} (${crews.length} ${crews.length === 1 ? "crew" : "crews"}, ${rows.length} shifts).`,
    {
      eventId,
    },
  );
  revalidatePath("/", "layout");
  return {
    ok: `Moved the game and ${rows.length} ${rows.length === 1 ? "shift" : "shifts"} ${delta > 0 ? "later" : "earlier"} by ${formatHours(hrs)} hr${hrs === 1 ? "" : "s"}. Publish to tell the crew.`,
  };
}
