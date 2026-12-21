"use server";

import { requireHere } from "@/lib/department";
import { rules, tooLateToRelease } from "@/lib/rules";
import { and, eq, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { features } from "@/lib/features";
import { loadMatchup, type MatchupResult } from "@/lib/matchup";
import { z } from "zod";
import { getDb } from "@/db";
import { events, people, personPhotos, positions, shifts, showTypes, pickupRequests, shiftReleases, availabilitySlots } from "@/db/schema";
import { listPeople, openShiftsFor, pickupCandidates, sentTo, releasedShifts, getEvent, getEventGroup, openPunch } from "@/lib/data";
import { audit } from "@/lib/audit";
import { can, canSchedule, isAdmin, requirePower, requireRole, type Viewer } from "@/lib/permissions";
import { mayActOnOwn } from "@/lib/payroll-rules";
import { notify, notifyAdmins } from "@/lib/notify";
import { notifySchedulers } from "@/lib/scheduler-alerts";
import { viewingPerson } from "@/lib/schedule-link";
import { formatDay, formatTime, hoursBetween, nowLocal } from "@/lib/time";

import { id, personName, ClockResult, clockPerson, NOT_RELEASED } from "./shared";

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
  // Everyone is told at once instead of one after another (Dec 7 list, Jake: approvals took too long).
  await Promise.all(
    reqs.map(async (r) => {
      const shift = await requestShift(r);
      await notify(r.personId, "changed", {
        subject: "Shift pickup not approved",
        text: shift ? `Your request to pick up ${shiftLine(shift)} wasn't approved: ${why}` : `Your shift pickup request wasn't approved: ${why}`,
      });
    }),
  );
}

/**
 * An administrator approving a pickup request from the dashboard header
 * (Jake, 2026-10-15). The person must still be able to work it (qualified,
 * free, hours left). A released shift becomes theirs and the person who
 * released it is marked unavailable then; an open shift fills one open spot.
 * Anyone else asking for that shift is told it went to someone else.
 */
export async function approvePickup(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const me = await requirePower("requests");
  const db = await getDb();
  // The two checks don't depend on each other, so they run together (Dec 7 list, Jake: approvals took too long).
  const [, cant] = await Promise.all([requireRequestHere(form), cantDecide(me, id.safeParse(form.get("id")).data ?? 0)]);
  if (cant) return { error: cant };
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
    line = shiftLine(shift);
    // The record, the log, the releaser's notice and the list of other askers don't wait on each other.
    const [, , , rest] = await Promise.all([
      db
        .update(shiftReleases)
        .set({ outcome: "picked_up", pickedUpById: person.id, endedAt: now })
        .where(and(eq(shiftReleases.shiftId, shift.id), isNull(shiftReleases.outcome))),
      audit("shift.picked_up", `${said} ${person.name} picking up ${shift.releasedByName}'s released shift: ${line}.`, {
        eventId: shift.eventId,
        personId: person.id,
      }),
      notify(shift.personId!, "changed", {
        subject: "Your released shift was picked up",
        text: `${person.name} picked up ${line}. It's off your schedule, and you're marked unavailable for that time.`,
      }),
      db
        .select()
        .from(pickupRequests)
        .where(and(eq(pickupRequests.shiftId, shift.id), eq(pickupRequests.status, "pending"), ne(pickupRequests.id, req.id))),
    ]);
    others = rest;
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
  await Promise.all([
    notify(person.id, "changed", { subject: "Shift pickup approved", text: `You're on ${line}. It's on your schedule.` }),
    declineRequests(others, "someone else was approved for it."),
  ]);
  revalidatePath("/", "layout");
  return { ok: `Approved. ${person.firstName} ${person.lastName} is on ${line}.` };
}

/**
 * Why `me` can't approve this pickup request, if they can't (security review, 2026-11-18): it's their own, or for a
 * shift they released (unless they're the department's only administrator), or, without being an administrator,
 * for a show type and position they don't schedule.
 */
async function cantDecide(me: Viewer, requestId: number): Promise<string | null> {
  const db = await getDb();
  const [req] = await db
    .select({ personId: pickupRequests.personId, positionId: pickupRequests.positionId, showTypeId: events.showTypeId, releasedBy: shifts.personId })
    .from(pickupRequests)
    .innerJoin(events, eq(events.id, pickupRequests.eventId))
    .leftJoin(shifts, eq(shifts.id, pickupRequests.shiftId))
    .where(eq(pickupRequests.id, requestId));
  if (!req) return null; // already gone: the claim below says so
  if (!(await mayActOnOwn(me, [req.personId, req.releasedBy])))
    return "You can't approve a pickup of your own shift or for yourself. Ask another administrator.";
  if (!isAdmin(me) && !canSchedule(me, req.showTypeId, req.positionId))
    return "That show type or position isn't in your Full-Time Staff permissions.";
  return null;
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
  const me = await requirePower("requests");
  const db = await getDb();
  await requireRequestHere(form);
  // Full-time staff decline only in the show types and positions they schedule (walkthrough, Dec 7).
  if (!isAdmin(me)) {
    const [area] = await db
      .select({ positionId: pickupRequests.positionId, showTypeId: events.showTypeId })
      .from(pickupRequests)
      .innerJoin(events, eq(events.id, pickupRequests.eventId))
      .where(eq(pickupRequests.id, id.safeParse(form.get("id")).data ?? 0));
    if (area && !canSchedule(me, area.showTypeId, area.positionId))
      return { error: "That show type or position isn't in your Full-Time Staff permissions." };
  }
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
  if (shift.startsAt <= nowLocal()) return { error: "That shift has already started, so it can't be released. Talk to your supervisor." };
  // No releases close to call time (Jake, 2026-11-26): the hours are set in Admin settings › Scheduling.
  const cutoff = rules().releaseCutoff;
  if (tooLateToRelease(shift.startsAt, nowLocal(), cutoff))
    return { error: `Shifts can't be released within ${cutoff} ${cutoff === 1 ? "hour" : "hours"} of call time. Talk to your supervisor.` };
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

export type Replacement = {
  id: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  /** Hours already scheduled that week, and what's left under their weekly limit (null: no limit). Never pay. */
  weekHours: number;
  hoursLeft: number | null;
  /** Only when the viewer may see phone numbers on the Game Day Board (same rule as the board's Call button). */
  phone: string | null;
};

/**
 * Replacement Finder on the Game Day Board: who could cover one shift right now. Administrators and Full-Time Staff
 * only (checked here, not just hidden in the page). It reuses pickupCandidates, so the list is exactly the people who
 * are free for the whole shift (no unavailable day, availability block, leave or overlapping shift), have the weekly
 * hours left, and are approved for the position and show type with current required certifications.
 */
export async function findReplacements(shiftId: number): Promise<{ error?: string; people?: Replacement[] }> {
  const me = await requireRole("scheduler");
  if (!Number.isInteger(shiftId) || shiftId <= 0) return { error: "Pick a shift first." };
  await requireHere(shifts, shiftId);
  const db = await getDb();
  const [row] = await db
    .select({
      id: shifts.id,
      eventId: shifts.eventId,
      positionId: shifts.positionId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      showTypeId: events.showTypeId,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, shiftId));
  if (!row) return { error: "That shift is gone." };
  if (row.endsAt <= nowLocal()) return { error: "That shift is already over." };
  const list = await pickupCandidates(row);
  const phones =
    can(me, "timeClock") || features().boardPhones ? new Map((await listPeople()).map((p) => [p.id, p.phone])) : new Map<number, string | null>();
  return {
    people: list
      .map((c) => ({
        id: c.id,
        firstName: c.firstName,
        lastName: c.lastName,
        photoVersion: c.photoVersion,
        weekHours: c.weekHours,
        hoursLeft: c.hoursLeft,
        phone: phones.get(c.id) ?? null,
      }))
      .sort((a, b) => a.firstName.localeCompare(b.firstName) || a.lastName.localeCompare(b.lastName)),
  };
}

/**
 * Assign on the Replacement Finder: puts the chosen person on this shift in place of whoever had it (or the open spot).
 * Administrators only, checked here. Eligibility is checked again right now with pickupCandidates, so a person who was
 * free a minute ago but got scheduled, marked unavailable or hit their weekly hours isn't assigned. The person
 * replaced, if any, and the new person are told, and it goes in the activity log.
 */
export async function assignReplacement(shiftId: number, personId: number): Promise<{ error?: string; ok?: string }> {
  await requireRole("admin");
  if (!Number.isInteger(shiftId) || shiftId <= 0 || !Number.isInteger(personId) || personId <= 0)
    return { error: "Pick a shift and a person first." };
  await requireHere(shifts, shiftId);
  const db = await getDb();
  const [row] = await db
    .select({
      id: shifts.id,
      eventId: shifts.eventId,
      positionId: shifts.positionId,
      startsAt: shifts.startsAt,
      endsAt: shifts.endsAt,
      showTypeId: events.showTypeId,
      title: events.title,
      positionName: positions.name,
      holderId: shifts.personId,
      publishedAt: shifts.publishedAt,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .innerJoin(positions, eq(positions.id, shifts.positionId))
    .where(eq(shifts.id, shiftId));
  if (!row) return { error: "That shift is gone." };
  if (row.endsAt <= nowLocal()) return { error: "That shift is already over." };
  const chosen = (await pickupCandidates(row)).find((c) => c.id === personId);
  if (!chosen) return { error: "They can't take it anymore: they're no longer free then, qualified for it, or under their weekly hours." };
  // Only if the shift still belongs to the same person (or is still open), so two assigns at once can't both win.
  const [taken] = await db
    .update(shifts)
    .set({ personId, status: row.publishedAt ? "confirmed" : "offered", seenAt: null, releasedAt: null, releaseNote: null, releasedTo: null })
    .where(and(eq(shifts.id, shiftId), row.holderId == null ? isNull(shifts.personId) : eq(shifts.personId, row.holderId)))
    .returning({ id: shifts.id });
  if (!taken) return { error: "That shift just changed. Look again." };
  const line = shiftLine(row);
  const name = `${chosen.firstName} ${chosen.lastName}`;
  await Promise.all([
    audit(
      "shift.replaced",
      `Assigned ${name} to ${line} from the Replacement Finder${row.holderId ? ` in place of ${await personName(row.holderId)}` : ""}.`,
      {
        eventId: row.eventId,
        personId,
      },
    ),
    notify(personId, "changed", { subject: "You were added to a shift", text: `You're on ${line}. It's on your schedule.` }),
    row.holderId ? notify(row.holderId, "changed", { subject: "You were taken off a shift", text: `${line} was given to someone else.` }) : null,
  ]);
  revalidatePath("/", "layout");
  return { ok: `${name} is on ${line}.` };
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
  // Only looks, so a My schedule link alone is enough.
  const person = await viewingPerson(token);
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
  const person = await viewingPerson(token);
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
            "Pick it up from your Dashboard or My Schedule.",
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
      : "Your shift is released, but no one qualified is free then right now. It stays yours until someone picks it up, so let your supervisor know.",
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
