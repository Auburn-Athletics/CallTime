"use server";

import { and, asc, eq, gt, gte, inArray, isNull, lt, max } from "drizzle-orm";
import { departmentForNew, inDepartment, requireHere } from "@/lib/department";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { events, people, positions, publishRequests, shifts, unavailability } from "@/db/schema";
import { blockedDuring, coverage, eligibleByPosition, getEvent, listEvents } from "@/lib/data";
import { audit } from "@/lib/audit";
import { notify, notifyAdmins } from "@/lib/notify";
import type { TemplateShift } from "@/lib/notify-templates";
import { canManageGames, canSchedule, deleteCheck, isAdmin, publishCheck, requirePower, requireRole, type Viewer } from "@/lib/permissions";
import { checkSchedule } from "@/lib/schedule-check";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal, toDate, today, weekStart } from "@/lib/time";

// The schedule's Tools menu: delete a day, week or month of games, or copy
// them to another day or week, with or without the crew on them.

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mode = z.enum(["day", "week", "month"]);
const copyMode = z.enum(["day", "week"]);
const ids = z.array(z.number().int().positive()).max(2000);

export type ToolGame = {
  id: number;
  title: string;
  showTypeId: number | null;
  day: string;
  startsAt: string;
  endsAt: string;
  total: number;
  filled: number;
  /** Whether this person may delete it: schedulers only trainings they oversee (Nov 27 list, Jake). */
  deletable: boolean;
};

/** First day of the range a tool works on: the day itself, the Sunday of its week, or the 1st of its month. */
function rangeStart(m: "day" | "week" | "month", d: string) {
  return m === "week" ? weekStart(d) : m === "month" ? `${d.slice(0, 8)}01` : d;
}

/** The day after the range: a month runs to the 1st of the next (Delete schedule, Jake 2026-10-16). */
function rangeEnd(m: "day" | "week" | "month", from: string) {
  if (m !== "month") return addDays(from, m === "week" ? 7 : 1);
  const [y, mo] = from.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, "0")}-01`;
}

/** Games in the picked day, week or month, for the tool pop-ups to list. */
export async function gamesInRange(input: { mode: string; date: string }): Promise<{ from: string; to: string; games: ToolGame[] }> {
  const m = mode.parse(input.mode);
  const from = rangeStart(m, day.parse(input.date));
  const to = rangeEnd(m, from);
  // Schedulers only see (and so only delete or copy) games of their show types.
  const v = await requireRole("scheduler");
  const list = (await listEvents(from, to)).filter((e) => canManageGames(v, e.showTypeId));
  const mayDelete = await deleteCheck(v);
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
        deletable: mayDelete(e.showTypeId),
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
  // Delete Schedule is for administrators only (Nov 30 list, Jake). A scheduler deletes one training from its page.
  await requireRole("admin");
  await needGames(eventIds);
  const db = await getDb();
  const titles = await db.select({ title: events.title, callTime: events.callTime }).from(events).where(inArray(events.id, eventIds));
  const list = titles.map((t) => `${t.title} (${formatShortDay(t.callTime)})`).join(", ");
  if (what === "games") {
    await db.delete(events).where(inArray(events.id, eventIds));
    await audit("games.deleted", `Deleted ${eventIds.length} ${eventIds.length === 1 ? "game" : "games"}: ${list}.`);
  } else {
    await db
      .update(shifts)
      .set({
        personId: null,
        status: "open",
        seenAt: null,
        publishedAt: null,
        releasedById: null,
        releasedAt: null,
        releaseNote: null,
        releasedTo: null,
      })
      .where(inArray(shifts.eventId, eventIds));
    await audit("games.crew_cleared", `Took the crew off ${eventIds.length} ${eventIds.length === 1 ? "game" : "games"}: ${list}.`);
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
  const m = copyMode.parse(input.mode);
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
    (
      await db
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.active, true), eq(people.approved, true)))
    ).map((p) => p.id),
  );

  // Who can come along is checked first; the copies are then saved together, or none are.
  const free = new Map<number, boolean>();
  if (withCrew)
    for (const e of source)
      for (const s of e.shifts)
        if (s.personId && s.status !== "declined")
          free.set(s.id, activeIds.has(s.personId) && (await isFree(s.personId, moveDays(s.startsAt, offset), moveDays(s.endsAt, offset))));

  let assigned = 0;
  let leftOpen = 0;
  await db.transaction(async (tx) => {
    // People put on a copy in this run, so nobody lands on two copies at the same time.
    const placed: { personId: number; startsAt: string; endsAt: string }[] = [];
    // Copied crews of one game stay one game.
    const newGroup = new Map<number, number>();
    for (const e of source) {
      const [copy] = await tx
        .insert(events)
        .values({
          title: e.title,
          showTypeId: e.showTypeId,
          sport: e.sport,
          showLevel: e.showLevel,
          showFormat: e.showFormat,
          venue: e.venue,
          outlet: e.outlet,
          callTime: moveDays(e.callTime, offset),
          startsAt: moveDays(e.startsAt, offset),
          endsAt: moveDays(e.endsAt, offset),
          notes: e.notes,
          groupId: e.groupId ? (newGroup.get(e.groupId) ?? null) : null,
        })
        .returning({ id: events.id });
      if (e.groupId && !newGroup.has(e.groupId)) {
        newGroup.set(e.groupId, copy.id);
        await tx.update(events).set({ groupId: copy.id }).where(eq(events.id, copy.id));
      }

      for (const s of e.shifts) {
        const startsAt = moveDays(s.startsAt, offset);
        const endsAt = moveDays(s.endsAt, offset);
        let personId: number | null = null;
        if (withCrew && s.personId && s.status !== "declined") {
          const clash = placed.some((p) => p.personId === s.personId && p.startsAt < endsAt && p.endsAt > startsAt);
          if (free.get(s.id) && !clash) personId = s.personId;
          else leftOpen++;
        }
        if (personId) {
          assigned++;
          placed.push({ personId, startsAt, endsAt });
        }
        await tx.insert(shifts).values({
          eventId: copy.id,
          positionId: s.positionId,
          personId,
          status: personId ? "confirmed" : "open",
          pickup: s.pickup && !personId,
          startsAt,
          endsAt,
        });
      }
    }
  });
  await audit(
    "games.copied",
    `Copied ${source.length} ${source.length === 1 ? "game" : "games"} from ${formatShortDay(`${sourceStart} 00:00:00`)} to ${formatShortDay(`${targetStart} 00:00:00`)}${withCrew ? `, with ${assigned} crew (${leftOpen} left open)` : ", without crew"}.`,
  );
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
      and(eq(shifts.personId, personId), inArray(shifts.status, ["offered", "confirmed"]), lt(shifts.startsAt, endsAt), gt(shifts.endsAt, startsAt)),
    );
  return !busy;
}

/** The most days Check Schedule starts with: today through the last unpublished shift, up to this many days. */
const CHECK_AHEAD_DAYS = 180;

/**
 * Where Check Schedule starts (fresh-eyes review, Jake 2026-11-26): today through the last day with an unpublished
 * shift a scheduler runs, instead of only the week on screen. Null when nothing from today on is unpublished.
 */
export async function unpublishedRange(): Promise<{ from: string; to: string } | null> {
  const v = await requireRole("scheduler");
  const from = today();
  const db = await getDb();
  const ids = isAdmin(v) ? null : [...v.showTypeIds];
  if (ids && !ids.length) return null;
  const [row] = await db
    .select({ last: max(shifts.startsAt) })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(
      and(
        isNull(shifts.publishedAt),
        gte(shifts.startsAt, `${from} 00:00:00`),
        lt(shifts.startsAt, `${addDays(from, CHECK_AHEAD_DAYS)} 00:00:00`),
        ids ? inArray(events.showTypeId, ids) : undefined,
        await inDepartment(events.departmentId),
      ),
    );
  return row?.last ? { from, to: row.last.slice(0, 10) } : null;
}

/** Check Schedule's first look in one round trip (Nov 30 list, Jake: it was two): the unpublished range and its check. */
export async function checkUnpublished() {
  const range = await unpublishedRange();
  if (!range) return { range: null, result: null };
  return { range, result: await scheduleCheck({ from: range.from, to: addDays(range.to, 1) }) };
}

/** Check Schedule (Jake, 2026-10-20): what to fix in [from, to) before publishing. Schedulers see their own show types. */
export async function scheduleCheck(input: { from: string; to: string }) {
  const v = await requireRole("scheduler");
  return checkSchedule(day.parse(input.from), day.parse(input.to), isAdmin(v) ? undefined : v.showTypeIds);
}

/** One game and position with unpublished shifts, a line in the Publish list (Nov 30 list, Jake). */
export type PublishItem = { key: string; title: string; positionName: string; day: string; startsAt: string; shiftIds: number[]; people: number };

export async function publishPreview(input: { from: string; to: string }) {
  const v = await requireRole("scheduler");
  const from = day.parse(input.from);
  const to = day.parse(input.to);
  const rows = await unpublished(from, to, v);
  const byKey = new Map<string, PublishItem & { who: Set<number> }>();
  for (const r of rows) {
    const key = `${r.eventId}-${r.positionId}`;
    const item = byKey.get(key) ?? {
      key,
      title: r.title,
      positionName: r.positionName,
      day: r.startsAt.slice(0, 10),
      startsAt: r.startsAt,
      shiftIds: [],
      people: 0,
      who: new Set<number>(),
    };
    item.shiftIds.push(r.id);
    if (r.personId) item.who.add(r.personId);
    byKey.set(key, item);
  }
  const items = [...byKey.values()].map(({ who, ...i }) => ({ ...i, people: who.size })).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  // What a scheduler can't publish but could ask an administrator to: the rest of their unpublished shifts in these dates.
  const mine = isAdmin(v) ? [] : (await unpublishedAll(from, to)).filter((r) => canSchedule(v, r.showTypeId, r.positionId));
  const mayNot = mine.length - rows.length;
  return {
    shifts: rows.length,
    people: new Set(rows.map((r) => r.personId).filter(Boolean)).size,
    limited: !isAdmin(v),
    items,
    needsAdmin: Math.max(0, mayNot),
  };
}

/** A scheduler telling the administrators the stretch of schedule they finished is ready for them to publish. */
export async function requestPublish(input: { from: string; to: string; note?: string }): Promise<{ ok?: string; error?: string }> {
  const v = await requireRole("scheduler");
  if (isAdmin(v)) return { error: "Administrators publish from the Publish button." };
  const from = day.parse(input.from);
  const to = day.parse(input.to);
  const may = await publishCheck(v);
  const theirs = (await unpublishedAll(from, to)).filter((r) => canSchedule(v, r.showTypeId, r.positionId) && !may(r.showTypeId, r.positionId));
  if (!theirs.length) return { error: "Nothing in those dates is waiting on an administrator." };
  const note =
    z
      .string()
      .trim()
      .max(500)
      .safeParse(input.note ?? "").data || null;
  const db = await getDb();
  const departmentId = await departmentForNew();
  const now = nowLocal();
  // One open request per scheduler: asking again updates it instead of stacking up.
  const [open] = await db
    .select({ id: publishRequests.id })
    .from(publishRequests)
    .where(and(eq(publishRequests.requesterId, v.id), eq(publishRequests.departmentId, departmentId), isNull(publishRequests.doneAt)));
  if (open) await db.update(publishRequests).set({ fromDay: from, toDay: to, note, createdAt: now }).where(eq(publishRequests.id, open.id));
  else await db.insert(publishRequests).values({ departmentId, requesterId: v.id, fromDay: from, toDay: to, note, createdAt: now });
  const range = from === to ? formatShortDay(`${from} 00:00:00`) : `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${to} 00:00:00`)}`;
  await audit(
    "schedule.publish_requested",
    `asked an administrator to publish ${theirs.length} ${theirs.length === 1 ? "shift" : "shifts"} (${range}).`,
    {},
    v,
  );
  await notifyAdmins(
    "changed",
    {
      subject: `${v.name} is ready to publish`,
      text: `${v.name} finished ${range} and asked you to publish it: ${theirs.length} unpublished ${theirs.length === 1 ? "shift" : "shifts"}.${note ? `\nNote: ${note}` : ""}\n\nOpen Requests › Ready to Publish on your Dashboard.`,
    },
    v.id,
  );
  revalidatePath("/", "layout");
  return { ok: "Asked the administrators to publish it." };
}

/** An administrator clearing a Ready to Publish request. */
export async function dismissPublishRequest(_prev: unknown, form: FormData): Promise<{ ok?: string; error?: string }> {
  await requirePower("publish");
  const id = z.coerce.number().int().positive().safeParse(form.get("id")).data;
  if (!id) return { error: "That request is gone." };
  await requireHere(publishRequests, id);
  const db = await getDb();
  await db.update(publishRequests).set({ doneAt: nowLocal() }).where(eq(publishRequests.id, id));
  revalidatePath("/", "layout");
  return { ok: "Request dismissed." };
}

/**
 * Finalizes the schedule for [from, to): every unpublished shift in it becomes
 * published (visible on the crew's My schedule pages), and each person on one
 * gets a notification listing their new or changed shifts.
 */
export async function publishSchedule(input: { from: string; to: string; exclude?: number[] }) {
  const from = day.parse(input.from);
  const to = day.parse(input.to);
  const skip = new Set(ids.parse(input.exclude ?? []));
  // Administrators publish everything; schedulers only their trainings and Office Hours (Jake, 2026-10-21).
  const v = await requireRole("scheduler");
  const rows = (await unpublished(from, to, v)).filter((r) => !skip.has(r.id));
  const range = `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(to, -1)} 00:00:00`)}`;
  return publishRows(rows, `Your schedule for ${range} is posted`, v.name);
}

/**
 * Publishes one position on one game, from its crew picker's Publish button:
 * the people on it hear about their shift, and open spots go out to everyone
 * who could pick them up.
 */
export async function publishPosition(eventId: number, positionId: number) {
  const v = await requireRole("scheduler");
  const event = await getEvent(eventId);
  if (!event) return { shifts: 0, people: 0, emailed: 0, openNotified: 0 };
  const first = dayKeyOf(event.shifts.reduce((m, s) => (s.startsAt < m ? s.startsAt : m), event.callTime));
  const rows = (await unpublished(first, addDays(first, 2), v)).filter((r) => r.eventId === eventId && r.positionId === positionId);
  return publishRows(rows, `You're on the schedule: ${event.title}`, v.name);
}

const dayKeyOf = (local: string) => local.slice(0, 10);

/** Marks shifts published and tells each person on them, and everyone who could pick up the open ones. */
async function publishRows(rows: Awaited<ReturnType<typeof unpublished>>, addedSubject: string, sender: string) {
  if (!rows.length) return { shifts: 0, people: 0, emailed: 0, openNotified: 0 };
  const db = await getDb();
  const now = nowLocal();
  const games = new Set(rows.map((r) => r.eventId));
  await db
    .update(shifts)
    .set({ publishedAt: now, everPublished: true })
    .where(
      inArray(
        shifts.id,
        rows.map((r) => r.id),
      ),
    );

  const byPerson = new Map<number, typeof rows>();
  for (const r of rows) if (r.personId) byPerson.set(r.personId, [...(byPerson.get(r.personId) ?? []), r]);
  const line = (r: (typeof rows)[number]) =>
    `${formatDay(r.startsAt)}: ${r.title}, ${r.positionName}, ${formatTime(r.startsAt)} – ${formatTime(r.endsAt)}`;
  const block = (r: (typeof rows)[number]) => ({ title: r.title, position: r.positionName, startsAt: r.startsAt, endsAt: r.endsAt, venue: r.venue });

  // Each person hears about new shifts ("schedule posted") and changed ones separately, by the ways they picked.
  let emailed = 0;
  for (const [personId, list] of byPerson) {
    const added = list.filter((r) => !r.everPublished);
    const changed = list.filter((r) => r.everPublished);
    if (
      added.length &&
      (await notify(personId, "published", { subject: addedSubject, text: added.map(line).join("\n"), shifts: added.map(block), sender })).email
    )
      emailed++;
    if (
      changed.length &&
      (
        await notify(personId, "changed", {
          subject: "Your schedule changed",
          text: changed.map(line).join("\n"),
          shifts: changed.map(block),
          sender,
        })
      ).email
    )
      emailed++;
  }
  // Open shifts: everyone qualified for the position and free at that time hears about them.
  const offers = await openShiftOffers(rows.filter((r) => r.pickup && !r.personId));
  for (const [personId, list] of offers) {
    const sent = await notify(personId, "pickup", {
      subject: "Open shifts you can pick up",
      text: `${list.map((o) => o.line).join("\n")}\nPick one up from your dashboard or My schedule.`,
      shifts: list.map((o) => o.shift),
      sender,
    });
    if (sent.email) emailed++;
  }
  const what = `${rows.length} ${rows.length === 1 ? "shift" : "shifts"} (${byPerson.size} ${byPerson.size === 1 ? "person" : "people"} told${offers.size ? `, ${offers.size} told about open shifts` : ""})`;
  await audit("schedule.published", games.size === 1 ? `Published ${rows[0].title}: ${what}.` : `Published ${what} across ${games.size} games.`, {
    eventId: games.size === 1 ? rows[0].eventId : null,
  });
  revalidatePath("/", "layout");
  return { shifts: rows.length, people: byPerson.size, emailed, openNotified: offers.size };
}

/** Who to tell about newly published open shifts: per person, a line for each game and position they could pick up. */
async function openShiftOffers(open: { eventId: number; positionId: number }[]) {
  const out = new Map<number, { line: string; shift: TemplateShift }[]>();
  for (const eventId of new Set(open.map((o) => o.eventId))) {
    const event = await getEvent(eventId);
    if (!event) continue;
    const eligible = await eligibleByPosition(event);
    const onGame = new Set(event.shifts.map((s) => s.personId));
    for (const positionId of new Set(open.filter((o) => o.eventId === eventId).map((o) => o.positionId))) {
      const spots = event.shifts.filter((s) => s.positionId === positionId && s.pickup && !s.personId);
      if (!spots.length) continue;
      const line = `${formatDay(event.startsAt)}: ${event.title}, ${spots[0].positionName}, ${formatTime(spots[0].startsAt)} – ${formatTime(spots[0].endsAt)} (${spots.length} open)`;
      const shift = { title: event.title, position: spots[0].positionName, startsAt: spots[0].startsAt, endsAt: spots[0].endsAt, venue: event.venue };
      for (const p of eligible[positionId] ?? []) {
        if (onGame.has(p.id)) continue;
        out.set(p.id, [...(out.get(p.id) ?? []), { line, shift }]);
      }
    }
  }
  return out;
}

/** Unpublished shifts in [from, to) that this person may publish (a scheduler: the trainings they oversee). */
async function unpublished(from: string, to: string, v: Viewer) {
  const may = await publishCheck(v);
  return (await unpublishedAll(from, to)).filter((r) => may(r.showTypeId, r.positionId));
}

/** Every unpublished shift in [from, to) in this department, whoever may publish it. */
async function unpublishedAll(from: string, to: string) {
  const db = await getDb();
  const rows = await db
    .select({
      id: shifts.id,
      personId: shifts.personId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      title: events.title,
      venue: events.venue,
      positionName: positions.name,
      showTypeId: events.showTypeId,
      positionId: shifts.positionId,
      eventId: shifts.eventId,
      pickup: shifts.pickup,
      everPublished: shifts.everPublished,
      email: people.email,
      scheduleToken: people.scheduleToken,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .leftJoin(people, eq(people.id, shifts.personId))
    .where(
      and(
        isNull(shifts.publishedAt),
        gte(shifts.startsAt, `${from} 00:00:00`),
        lt(shifts.startsAt, `${to} 00:00:00`),
        await inDepartment(events.departmentId),
      ),
    )
    .orderBy(asc(shifts.startsAt));
  return rows;
}

async function needGames(eventIds: number[]) {
  const v = await requireRole("scheduler");
  await requireHere(events, ...eventIds);
  const db = await getDb();
  const rows = await db.select({ showTypeId: events.showTypeId }).from(events).where(inArray(events.id, eventIds));
  if (!rows.every((r) => canManageGames(v, r.showTypeId))) throw new Error("Those games aren't all in your scheduler permissions.");
}
