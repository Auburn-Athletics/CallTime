"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { warnAfterClockIn } from "@/lib/tardy-warning";
import { features } from "@/lib/features";
import { z } from "zod";
import { getDb } from "@/db";
import { events, people, shifts, timePunches } from "@/db/schema";
import { clockState, openPunch } from "@/lib/data";
import { audit } from "@/lib/audit";
import { notify, notifyAdmins } from "@/lib/notify";
import { addMinutes, formatDay, formatTime, nowLocal, nowWithOffset } from "@/lib/time";
import { endBreakAt, LATE_OPEN_AFTER, LATE_OPENS_BEFORE, RUNNING_LATE_CHOICES } from "@/lib/clock";
import { nearestPlace } from "@/lib/geo";
import { autoClockOut } from "@/lib/settings";

import { id, ClockResult, clockPerson, insertPunch } from "./shared";

const OVERLAP = "You already have clock time that runs past now. Ask an administrator to fix it.";

/**
 * Crew clocking themselves in from the dashboard or My schedule: only from
 * the minutes Admin settings allows before a shift starts, for a position they're approved for.
 */
export async function clockIn(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in to clock in." };
  if (!features().clockIn) return { error: "Your department doesn't use the time clock." };
  const positionId = id.safeParse(form.get("positionId")).data;
  if (!positionId) return { error: "Pick the position you're working." };
  // The offset says which pass of the repeated hour it was on the night clocks fall back (migration 0063).
  const { at: now, offset } = nowWithOffset();
  const state = await clockState(person.id, now);
  if (state.open) return { error: "You're already clocked in." };
  // Office Hours and training: schedulers clock in any time, with no shift.
  if (form.get("anytime") === "1") {
    if (!state.anytime.some((p) => p.id === positionId)) return { error: "You can't clock in for that without a shift." };
    const saved = await insertPunch({
      personId: person.id,
      shiftId: null,
      positionId,
      showTypeId: null,
      clockIn: now,
      clockInOffset: offset,
      source: "self",
    });
    if (saved !== "ok") return { error: saved === "open" ? "You're already clocked in." : OVERLAP };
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
  const saved = await insertPunch({
    personId: person.id,
    shiftId: state.shift.id,
    positionId,
    showTypeId: shift?.showTypeId ?? null,
    clockIn: now,
    clockInOffset: offset,
    source: "self",
  });
  if (saved !== "ok") return { error: saved === "open" ? "You're already clocked in." : OVERLAP };
  // Three tardies in a semester warns them and the administrators (Jake, 2026-11-13), after the reply.
  const shiftStart = state.shift.startsAt;
  after(() => warnAfterClockIn(person, now, shiftStart).catch((e) => console.error("Tardy warning failed:", e)));
  revalidatePath("/", "layout");
  return { ok: "You're clocked in." };
}

/** Ends the open clock-in. The time then waits on Time Clock › Manage time sheets for approval. */
export async function clockOut(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in to clock out." };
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
  const { at, offset } = nowWithOffset();
  // Clocking out during a break ends the break then.
  const [done] = await db
    .update(timePunches)
    .set({
      clockOut: at,
      clockOutOffset: offset,
      notes: open.notes ? `${open.notes}\n${note}` : note,
      ...(open.breakStartedAt ? endBreakAt(open, at) : {}),
    })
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
  // Only for someone who agreed to location checks (security review, 2026-11-18; setLocationConsent).
  if (!person?.locationConsentAt) return null;
  const { places, miles } = await autoClockOut();
  if (miles == null || !places.length) return null;
  const near = nearestPlace(places, { lat, lng })!;
  // A rough reading could be closer than it looks, so only its nearest possible spot counts.
  if (near.miles - accuracyMeters / 1609.34 <= miles) return null;
  const open = await openPunch(person.id);
  if (!open) return null;
  const { at, offset } = nowWithOffset();
  const away = `${Math.round(near.miles * 10) / 10} miles from ${near.place.name}`;
  const state = await clockState(person.id, at);
  const note = [state.open?.suggestedNote, `Auto clocked out: ${away}`].filter(Boolean).join(" · ");
  const db = await getDb();
  const [done] = await db
    .update(timePunches)
    .set({
      clockOut: at,
      clockOutOffset: offset,
      notes: open.notes ? `${open.notes}\n${note}` : note,
      ...(open.breakStartedAt ? endBreakAt(open, at) : {}),
    })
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
 * Agreeing to (or turning off) location checks for Auto Clock-Out (security review, 2026-11-18). Asked once,
 * the first time someone is on the clock with it on; turned off or back on from Profile. Until they agree,
 * their phone sends nothing and reportLocation ignores them.
 */
export async function setLocationConsent(on: boolean, token?: string) {
  const form = new FormData();
  if (token) form.set("token", token);
  const person = await clockPerson(form);
  if (!person) return;
  const db = await getDb();
  await db
    .update(people)
    .set({ locationConsentAt: on ? nowLocal() : null })
    .where(eq(people.id, person.id));
  await audit(on ? "person.location_on" : "person.location_off", `${person.firstName} ${person.lastName} turned ${on ? "on" : "off"} location checks for automatic clock-out.`, { personId: person.id }, person);
  revalidatePath("/", "layout");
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
 * Running Late (Jake, 2026-11-17): on game day, the person on a published shift says they'll be N minutes late. It
 * shows on the Game Day Board instead of "missing", and administrators are told. Saying it again replaces the time.
 */
export async function reportRunningLate(_prev: ClockResult, form: FormData): Promise<ClockResult> {
  const person = await clockPerson(form);
  if (!person) return { error: "Sign in again, then try again." };
  const shiftId = id.safeParse(form.get("shiftId")).data;
  const minutes = Number(form.get("minutes"));
  if (!shiftId || !(RUNNING_LATE_CHOICES as readonly number[]).includes(minutes)) return { error: "Pick how late you'll be." };
  const db = await getDb();
  const [shift] = await db
    .select({
      id: shifts.id,
      personId: shifts.personId,
      startsAt: shifts.startsAt,
      publishedAt: shifts.publishedAt,
      title: events.title,
      attendance: shifts.attendance,
    })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, shiftId));
  if (!shift || shift.personId !== person.id || !shift.publishedAt) return { error: "That isn't one of your shifts." };
  const now = nowLocal();
  if (now < addMinutes(shift.startsAt, -LATE_OPENS_BEFORE) || now > addMinutes(shift.startsAt, LATE_OPEN_AFTER))
    return { error: "Running Late opens 3 hours before your shift." };
  if (shift.attendance) return { error: "An administrator has already marked this shift." };
  const [punched] = await db
    .select({ id: timePunches.id })
    .from(timePunches)
    .where(and(eq(timePunches.shiftId, shiftId), eq(timePunches.personId, person.id)))
    .limit(1);
  if (punched) return { error: "You're already clocked in for this shift." };
  await db.update(shifts).set({ runningLateMinutes: minutes, runningLateAt: now }).where(eq(shifts.id, shiftId));
  // Arriving at: the later of now and the shift start, plus the minutes.
  const eta = addMinutes(now > shift.startsAt ? now : shift.startsAt, minutes);
  const name = `${person.firstName} ${person.lastName}`;
  await notifyAdmins(
    "running_late",
    {
      subject: `${name} is running ${minutes} min late`,
      text: `${name} is running about ${minutes} minutes late for ${shift.title ?? "their shift"} (call ${formatTime(shift.startsAt)}). They expect to arrive around ${formatTime(eta)}.`,
      path: "/time-clock/board",
      sender: name,
    },
    person.id,
  );
  await audit("shift.running_late", `${name} said they're running ${minutes} minutes late for ${shift.title ?? "a shift"}.`, { personId: person.id });
  revalidatePath("/", "layout");
  return { ok: `Thanks. Your producers know you'll be there around ${formatTime(eta)}.` };
}

/** Profile › Location checks: the On/Off button. */
export async function saveLocationConsent(form: FormData) {
  await setLocationConsent(form.get("on") === "1");
}
