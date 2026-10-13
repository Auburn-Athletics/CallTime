"use server";

import { and, asc, eq, gt, gte, inArray, isNull, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { events, notifications, people, positions, shifts, unavailability } from "@/db/schema";
import { blockedDuring, coverage, eligibleByPosition, getEvent, listEvents } from "@/lib/data";
import { sendEmail } from "@/lib/email";
import { canManageGames, canSchedule, requireRole, type Viewer } from "@/lib/permissions";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal, toDate, weekStart } from "@/lib/time";

// The schedule's Tools menu: delete a day or week of games, or copy them to
// another day or week, with or without the crew on them.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mode = z.enum(["day", "week"]);
const ids = z.array(z.number().int().positive()).max(500);

export type ToolGame = {
  id: number;
  title: string;
  showTypeId: number | null;
  day: string;
  startsAt: string;
  endsAt: string;
  total: number;
  filled: number;
};

/** First day of the range a tool works on: the day itself, or the Sunday of its week. */
function rangeStart(m: "day" | "week", d: string) {
  return m === "week" ? weekStart(d) : d;
}

/** Games in the picked day or week, for the tool pop-ups to list. */
export async function gamesInRange(input: { mode: string; date: string }): Promise<{ from: string; to: string; games: ToolGame[] }> {
  const m = mode.parse(input.mode);
  const from = rangeStart(m, day.parse(input.date));
  const to = addDays(from, m === "week" ? 7 : 1);
  // Schedulers only see (and so only delete or copy) games of their show types.
  const v = await requireRole("scheduler");
  const list = (await listEvents(from, to)).filter((e) => canManageGames(v, e.showTypeId));
  return {
    from,
    to,
    games: list.map((e) => {
      const c = coverage(e);
      return {
        id: e.id,
        title: e.title,
        showTypeId: e.showTypeId,
        day: e.callTime.slice(0, 10),
        startsAt: e.startsAt,
        endsAt: e.endsAt,
        total: c.total,
        filled: c.total - c.open,
      };
    }),
  };
}

/**
 * Deletes the picked games with all their shifts, or (what = "crew") keeps
 * the games and their shift boxes and only takes the people off them.
 */
export async function deleteGames(input: { eventIds: number[]; what: string }): Promise<{ count: number }> {
  const eventIds = ids.parse(input.eventIds);
  const what = z.enum(["games", "crew"]).parse(input.what);
  if (!eventIds.length) return { count: 0 };
  await needGames(eventIds);
  const db = await getDb();
  if (what === "games") {
    await db.delete(events).where(inArray(events.id, eventIds));
  } else {
    await db.update(shifts).set({ personId: null, status: "open", seenAt: null, publishedAt: null }).where(inArray(shifts.eventId, eventIds));
  }
  revalidatePath("/", "layout");
  return { count: eventIds.length };
}

/** Moves a "YYYY-MM-DD HH:MM:SS" time by whole days, keeping the clock time. */
const moveDays = (local: string, days: number) => `${addDays(local.slice(0, 10), days)}${local.slice(10)}`;

/**
 * Copies the picked games from one day or week to another, keeping each
 * game's weekday and times. With crew, people come along unless they are
 * unavailable that day or already working then; those spots are left open.
 */
export async function copyGames(input: {
  mode: string;
  from: string;
  to: string;
  eventIds: number[];
  withCrew: boolean;
}): Promise<{ games: number; assigned: number; leftOpen: number }> {
  const m = mode.parse(input.mode);
  const eventIds = ids.parse(input.eventIds);
  const withCrew = z.boolean().parse(input.withCrew);
  const sourceStart = rangeStart(m, day.parse(input.from));
  const targetStart = rangeStart(m, day.parse(input.to));
  const offset = Math.round((toDate(targetStart).getTime() - toDate(sourceStart).getTime()) / 86_400_000);
  if (!eventIds.length || offset === 0) return { games: 0, assigned: 0, leftOpen: 0 };
  await needGames(eventIds);

  const db = await getDb();
  const source = (await listEvents(sourceStart, addDays(sourceStart, m === "week" ? 7 : 1))).filter((e) => eventIds.includes(e.id));
  const activeIds = new Set(
    (await db.select({ id: people.id }).from(people).where(and(eq(people.active, true), eq(people.approved, true)))).map((p) => p.id),
  );

  let assigned = 0;
  let leftOpen = 0;
  for (const e of source) {
    const [copy] = await db
      .insert(events)
      .values({
        title: e.title,
        showTypeId: e.showTypeId,
        sport: e.sport,
        venue: e.venue,
        outlet: e.outlet,
        callTime: moveDays(e.callTime, offset),
        startsAt: moveDays(e.startsAt, offset),
        endsAt: moveDays(e.endsAt, offset),
        notes: e.notes,
      })
      .returning({ id: events.id });

    for (const s of e.shifts) {
      const startsAt = moveDays(s.startsAt, offset);
      const endsAt = moveDays(s.endsAt, offset);
      let personId: number | null = null;
      if (withCrew && s.personId && s.status !== "declined") {
        if (activeIds.has(s.personId) && (await isFree(s.personId, startsAt, endsAt))) personId = s.personId;
        else leftOpen++;
      }
      if (personId) assigned++;
      await db.insert(shifts).values({
        eventId: copy.id,
        positionId: s.positionId,
        personId,
        status: personId ? "offered" : "open",
        pickup: s.pickup && !personId,
        startsAt,
        endsAt,
      });
    }
  }
  revalidatePath("/", "layout");
  return { games: source.length, assigned, leftOpen };
}

/** Not marked unavailable that day and not on another offered or confirmed shift at that time. */
async function isFree(personId: number, startsAt: string, endsAt: string) {
  const db = await getDb();
  const [off] = await db
    .select({ id: unavailability.id })
    .from(unavailability)
    .where(and(eq(unavailability.personId, personId), eq(unavailability.day, startsAt.slice(0, 10))));
  if (off) return false;
  if ((await blockedDuring(startsAt, endsAt, personId)).size) return false;
  const [busy] = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(
      and(
        eq(shifts.personId, personId),
        inArray(shifts.status, ["offered", "confirmed"]),
        lt(shifts.startsAt, endsAt),
        gt(shifts.endsAt, startsAt),
      ),
    );
  return !busy;
}

/** Unpublished shifts (new or changed since the last publish) in [from, to), and who they would notify. */
export async function publishPreview(input: { from: string; to: string }) {
  const rows = await unpublished(day.parse(input.from), day.parse(input.to), await requireRole("scheduler"));
  return { shifts: rows.length, people: new Set(rows.map((r) => r.personId).filter(Boolean)).size };
}

/**
 * Finalizes the schedule for [from, to): every unpublished shift in it becomes
 * published (visible on the crew's My schedule pages), and each person on one
 * gets a notification listing their new or changed shifts.
 */
export async function publishSchedule(input: { from: string; to: string }) {
  const from = day.parse(input.from);
  const to = day.parse(input.to);
  const rows = await unpublished(from, to, await requireRole("scheduler"));
  if (!rows.length) return { shifts: 0, people: 0, emailed: 0, openNotified: 0 };

  const db = await getDb();
  const now = nowLocal();
  await db.update(shifts).set({ publishedAt: now }).where(inArray(shifts.id, rows.map((r) => r.id)));

  const byPerson = new Map<number, typeof rows>();
  for (const r of rows) if (r.personId) byPerson.set(r.personId, [...(byPerson.get(r.personId) ?? []), r]);
  const range = `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(to, -1)} 00:00:00`)}`;

  let emailed = 0;
  for (const [personId, list] of byPerson) {
    const lines = list.map((r) => `${formatDay(r.startsAt)}: ${r.title}, ${r.positionName}, ${formatTime(r.startsAt)} – ${formatTime(r.endsAt)}`);
    const message = `Your schedule for ${range} is published. New or changed shifts:\n${lines.join("\n")}`;
    const [note] = await db.insert(notifications).values({ personId, message, createdAt: now }).returning({ id: notifications.id });
    if (await emailCrew(list[0].email, list[0].scheduleToken, `Your schedule for ${range}`, message)) {
      await db.update(notifications).set({ emailedAt: nowLocal() }).where(eq(notifications.id, note.id));
      emailed++;
    }
  }
  // Open shifts: everyone qualified for the position and free at that time hears about them.
  const offers = await openShiftOffers(rows.filter((r) => r.pickup && !r.personId));
  for (const [personId, { email, token, lines }] of offers) {
    const message = `Open shifts you can pick up:\n${lines.join("\n")}\nPick one up from your dashboard or My schedule.`;
    const [note] = await db.insert(notifications).values({ personId, message, createdAt: now }).returning({ id: notifications.id });
    if (await emailCrew(email, token, "Open shifts you can pick up", message)) {
      await db.update(notifications).set({ emailedAt: nowLocal() }).where(eq(notifications.id, note.id));
      emailed++;
    }
  }
  revalidatePath("/", "layout");
  return { shifts: rows.length, people: byPerson.size, emailed, openNotified: offers.size };
}

/** Who to tell about newly published open shifts: per person, a line for each game and position they could pick up. */
async function openShiftOffers(open: { eventId: number; positionId: number }[]) {
  const out = new Map<number, { email: string | null; token: string; lines: string[] }>();
  const db = await getDb();
  const crew = await db.select({ id: people.id, email: people.email, token: people.scheduleToken }).from(people);
  for (const eventId of new Set(open.map((o) => o.eventId))) {
    const event = await getEvent(eventId);
    if (!event) continue;
    const eligible = await eligibleByPosition(event);
    const onGame = new Set(event.shifts.map((s) => s.personId));
    for (const positionId of new Set(open.filter((o) => o.eventId === eventId).map((o) => o.positionId))) {
      const spots = event.shifts.filter((s) => s.positionId === positionId && s.pickup && !s.personId);
      if (!spots.length) continue;
      const line = `${formatDay(event.startsAt)}: ${event.title}, ${spots[0].positionName}, ${formatTime(spots[0].startsAt)} – ${formatTime(spots[0].endsAt)} (${spots.length} open)`;
      for (const p of eligible[positionId] ?? []) {
        if (onGame.has(p.id)) continue;
        const c = crew.find((x) => x.id === p.id)!;
        const entry = out.get(p.id) ?? { email: c.email, token: c.token, lines: [] };
        entry.lines.push(line);
        out.set(p.id, entry);
      }
    }
  }
  return out;
}

/** Unpublished shifts in [from, to) that this person may publish (a scheduler: their show types and positions). */
async function unpublished(from: string, to: string, v: Viewer) {
  const db = await getDb();
  const rows = await db
    .select({
      id: shifts.id,
      personId: shifts.personId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      positionName: positions.name,
      showTypeId: events.showTypeId,
      positionId: shifts.positionId,
      eventId: shifts.eventId,
      pickup: shifts.pickup,
      email: people.email,
      scheduleToken: people.scheduleToken,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(people, eq(people.id, shifts.personId))
    .where(and(isNull(shifts.publishedAt), gte(shifts.startsAt, `${from} 00:00:00`), lt(shifts.startsAt, `${to} 00:00:00`)))
    .orderBy(asc(shifts.startsAt));
  return rows.filter((r) => canSchedule(v, r.showTypeId, r.positionId));
}

async function needGames(eventIds: number[]) {
  const v = await requireRole("scheduler");
  const db = await getDb();
  const rows = await db.select({ showTypeId: events.showTypeId }).from(events).where(inArray(events.id, eventIds));
  if (!rows.every((r) => canManageGames(v, r.showTypeId))) throw new Error("Those games aren't all in your scheduler permissions.");
}

/** Emails a crew member, with a link to their schedule when APP_URL is set. */
function emailCrew(to: string | null, token: string | null, subject: string, text: string) {
  const link = process.env.APP_URL && token ? `\n\nSee your schedule: ${process.env.APP_URL.replace(/\/$/, "")}/my/${token}` : "";
  return sendEmail(to, subject, text + link);
}
