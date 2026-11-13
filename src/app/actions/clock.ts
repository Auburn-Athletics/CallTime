"use server";

import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { warnAfterClockIn } from "@/lib/tardy-warning";
import { features } from "@/lib/features";
import { z } from "zod";
import { getDb } from "@/db";
import { events, shifts, timePunches } from "@/db/schema";
import { clockState, openPunch } from "@/lib/data";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { formatDay, formatTime, nowLocal } from "@/lib/time";
import { endBreakAt } from "@/lib/clock";
import { nearestPlace } from "@/lib/geo";
import { autoClockOut } from "@/lib/settings";

import { id, ClockResult, clockPerson, insertPunch } from "./shared";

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
  // Three tardies in a semester warns them and the administrators (Jake, 2026-11-13), after the reply.
  const shiftStart = state.shift.startsAt;
  after(() => warnAfterClockIn(person, now, shiftStart).catch((e) => console.error("Tardy warning failed:", e)));
  revalidatePath("/", "layout");
  return { ok: "You're clocked in." };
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
