"use server";

import { rules } from "@/lib/rules";
import { features } from "@/lib/features";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { requireHere } from "@/lib/department";
import { shifts, shiftSwaps } from "@/db/schema";
import { audit } from "@/lib/audit";
import { personByScheduleToken } from "@/lib/data";
import { notify } from "@/lib/notify";
import { canSchedule, isAdmin, requirePower } from "@/lib/permissions";
import { mayActOnOwn } from "@/lib/payroll-rules";
import { currentPerson } from "@/lib/session";
import { canSwap, cancelSwapsFor, swapOptions, swapShift, type SwapShift } from "@/lib/swaps";
import { formatDay, formatTime, nowLocal } from "@/lib/time";

// Shift swaps (Jake, 2026-10-20): an employee offers one of their shifts for a
// coworker's, the coworker accepts, and an administrator approves the trade.

type Result = { error?: string; ok?: string } | null;
const id = z.coerce.number().int().positive();

/** The signed-in person, or the owner of a My schedule link. */
async function swapPerson(token?: string | null) {
  const person = token ? await personByScheduleToken(token) : await currentPerson();
  return person?.active && person.approved ? person : null;
}

const line = (s: Pick<SwapShift, "title" | "positionName" | "startsAt" | "endsAt">) =>
  `${s.title}, ${s.positionName}, ${formatDay(s.startsAt)} ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;

export type SwapChoice = {
  shiftId: number;
  title: string;
  positionName: string;
  startsAt: string;
  endsAt: string;
  person: { id: number; firstName: string; lastName: string; photoVersion: string | null };
};

/** Coworkers' shifts the person could trade this one for: both of them able to work the other's. */
export async function swapChoices(shiftId: number, token?: string): Promise<{ error?: string; choices?: SwapChoice[] }> {
  if (!features().swaps) return { error: "Shift swaps are turned off." };
  const person = await swapPerson(token);
  if (!person) return { error: "Sign in again, then swap the shift." };
  const options = await swapOptions(person.id, id.parse(shiftId), nowLocal());
  if (!options) return { error: "That shift can't be swapped: it has started, been released, or isn't yours anymore." };
  return {
    choices: options.map((o) => ({
      shiftId: o.id,
      title: o.title,
      positionName: o.positionName,
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      person: { id: o.personId!, firstName: o.firstName, lastName: o.lastName, photoVersion: o.photoVersion },
    })),
  };
}

/** Asks a coworker to trade: the asker's shift for theirs. */
export async function requestSwap(_prev: Result, form: FormData): Promise<Result> {
  if (!features().swaps) return { error: "Shift swaps are turned off." };
  const person = await swapPerson(form.get("token") as string | null);
  if (!person) return { error: "Sign in again, then swap the shift." };
  const [mine, theirs] = await Promise.all([swapShift(id.parse(form.get("shiftId"))), swapShift(id.safeParse(form.get("withShiftId")).data ?? 0)]);
  if (!theirs) return { error: "Pick the shift you want to swap for." };
  const now = nowLocal();
  if (!mine || mine.personId !== person.id || !(await canSwap(mine, theirs, now)))
    return { error: "Those two shifts can't be swapped anymore. Close this and try again." };
  const note =
    z
      .string()
      .trim()
      .max(500)
      .safeParse(form.get("note") ?? "").data || null;
  const db = await getDb();
  const [dupe] = await db
    .select({ id: shiftSwaps.id })
    .from(shiftSwaps)
    .where(and(eq(shiftSwaps.fromShiftId, mine.id), eq(shiftSwaps.toShiftId, theirs.id), inArray(shiftSwaps.status, ["asked", "accepted"])));
  if (dupe) return { ok: "You already asked for that swap." };
  // The database keeps one open request per pair of shifts, so a double tap asks once.
  const [asked] = await db
    .insert(shiftSwaps)
    .values({ requesterId: person.id, partnerId: theirs.personId!, fromShiftId: mine.id, toShiftId: theirs.id, note, createdAt: now })
    .onConflictDoNothing()
    .returning({ id: shiftSwaps.id });
  if (!asked) return { ok: "You already asked for that swap." };
  await audit("shift.swap_asked", `asked to swap ${line(mine)} for ${line(theirs)}.`, { eventId: mine.eventId, personId: person.id }, person);
  await notify(theirs.personId!, "changed", {
    subject: `${person.firstName} ${person.lastName} wants to swap shifts`,
    text: `They'd work your ${line(theirs)}.\nYou'd work their ${line(mine)}.${note ? `\nNote: ${note}` : ""}\n\nAccept or decline it on your Dashboard or My schedule.`,
  });
  revalidatePath("/", "layout");
  return { ok: "Asked. You'll get a notification when they answer." };
}

/** One open swap, for the person answering or cancelling it. */
async function loadSwap(swapId: number) {
  const db = await getDb();
  const [swap] = await db.select().from(shiftSwaps).where(eq(shiftSwaps.id, swapId));
  return swap ?? null;
}

/** The coworker accepting (it goes to an administrator to approve) or declining a swap. */
export async function answerSwap(_prev: Result, form: FormData): Promise<Result> {
  const person = await swapPerson(form.get("token") as string | null);
  if (!person) return { error: "Sign in again, then answer the swap." };
  const swap = await loadSwap(id.safeParse(form.get("id")).data ?? 0);
  if (!swap || swap.partnerId !== person.id || swap.status !== "asked") return { error: "That swap was already answered or cancelled." };
  const [from, to] = await Promise.all([swapShift(swap.fromShiftId), swapShift(swap.toShiftId)]);
  const accept = form.get("answer") === "accept";
  const now = nowLocal();
  const db = await getDb();
  if (accept && (!from || !to || !(await canSwap(from, to, now)))) {
    await db.update(shiftSwaps).set({ status: "cancelled", answeredAt: now }).where(eq(shiftSwaps.id, swap.id));
    revalidatePath("/", "layout");
    return { error: "Those shifts can't be swapped anymore, so the request was cancelled." };
  }
  const [answered] = await db
    .update(shiftSwaps)
    .set({ status: accept ? "accepted" : "declined", answeredAt: now })
    .where(and(eq(shiftSwaps.id, swap.id), eq(shiftSwaps.status, "asked")))
    .returning({ id: shiftSwaps.id });
  if (!answered) return { error: "That swap was already answered or cancelled." };
  // Swaps that need no administrator (Admin settings › Scheduling, Jake 2026-11-01) trade as soon as the coworker says yes.
  if (accept && rules().swapApproval === "auto") {
    const traded = await tradeAccepted({ ...swap, status: "accepted" }, person);
    return traded?.ok ? { ok: "Accepted. The two shifts have traded." } : traded;
  }
  if (from && to) {
    await audit(
      accept ? "shift.swap_accepted" : "shift.swap_declined",
      `${accept ? "accepted" : "declined"} swapping ${line(to)} for ${line(from)}.`,
      {
        eventId: to.eventId,
        personId: person.id,
      },
      person,
    );
    await notify(swap.requesterId, "changed", {
      subject: accept ? "Your shift swap was accepted" : "Your shift swap was declined",
      text: accept
        ? `${person.firstName} ${person.lastName} said yes to trading ${line(from)} for ${line(to)}. It goes to an administrator to approve.`
        : `${person.firstName} ${person.lastName} said no to trading ${line(from)} for ${line(to)}.`,
    });
  }
  revalidatePath("/", "layout");
  return { ok: accept ? "Accepted. An administrator approves it next." : "Declined." };
}

/** The asker taking back a swap request before it's approved. */
export async function cancelSwap(_prev: Result, form: FormData): Promise<Result> {
  const person = await swapPerson(form.get("token") as string | null);
  if (!person) return { error: "Sign in again, then cancel the swap." };
  const swap = await loadSwap(id.safeParse(form.get("id")).data ?? 0);
  if (!swap || swap.requesterId !== person.id || (swap.status !== "asked" && swap.status !== "accepted"))
    return { error: "That swap was already approved, declined or cancelled." };
  const db = await getDb();
  await db.update(shiftSwaps).set({ status: "cancelled" }).where(eq(shiftSwaps.id, swap.id));
  revalidatePath("/", "layout");
  return { ok: "Swap request cancelled." };
}

/**
 * An administrator approving an accepted swap from the dashboard header: if
 * both can still work the other's shift, the two shifts trade people and stay
 * published, and both hear about it. Other open swaps for either shift end.
 */
export async function approveSwap(_prev: Result, form: FormData): Promise<Result> {
  const admin = await requirePower("requests");
  const swap = await loadSwap(id.safeParse(form.get("id")).data ?? 0);
  if (!swap || swap.status !== "accepted") return { error: "That swap was already handled." };
  await requireHere(shifts, swap.fromShiftId);
  // Nobody approves a swap they're in (security review, 2026-11-18), unless they're the department's only administrator;
  // and someone approving with Approve Shift Requests only approves swaps between shifts they schedule.
  if (!(await mayActOnOwn(admin, [swap.requesterId, swap.partnerId])))
    return { error: "You can't approve a swap you're part of. Ask another administrator." };
  if (!isAdmin(admin)) {
    const both = await Promise.all([swapShift(swap.fromShiftId), swapShift(swap.toShiftId)]);
    if (both.some((s) => s && !canSchedule(admin, s.showTypeId, s.positionId)))
      return { error: "One of those shifts isn't in your scheduler permissions." };
  }
  return tradeAccepted(swap, admin);
}

/** Trades the two shifts of an accepted swap: an administrator's approval, or the coworker's yes when swaps need no approval. */
async function tradeAccepted(swap: NonNullable<Awaited<ReturnType<typeof loadSwap>>>, actor: Parameters<typeof audit>[3]): Promise<Result> {
  const [from, to] = await Promise.all([swapShift(swap.fromShiftId), swapShift(swap.toShiftId)]);
  const now = nowLocal();
  const db = await getDb();
  if (!from || !to || from.personId !== swap.requesterId || to.personId !== swap.partnerId || !(await canSwap(from, to, now))) {
    // Only while it's still waiting: a second tap right after an approval must not undo it.
    const [cancelled] = await db
      .update(shiftSwaps)
      .set({ status: "cancelled", decidedAt: now })
      .where(and(eq(shiftSwaps.id, swap.id), eq(shiftSwaps.status, "accepted")))
      .returning({ id: shiftSwaps.id });
    if (!cancelled) return { error: "That swap was already handled." };
    revalidatePath("/", "layout");
    return {
      error: "They can't trade anymore: a shift changed, or one of them is no longer free, approved or under their hours. The swap was cancelled.",
    };
  }
  const traded = await db
    .transaction(async (tx) => {
      // Claimed first, so two approvals at once trade the shifts only once.
      const [claimed] = await tx
        .update(shiftSwaps)
        .set({ status: "approved", decidedAt: now })
        .where(and(eq(shiftSwaps.id, swap.id), eq(shiftSwaps.status, "accepted")))
        .returning({ id: shiftSwaps.id });
      if (!claimed) {
        tx.rollback();
        return false;
      }
      const set = { status: "confirmed" as const, seenAt: null, publishedAt: now, everPublished: true };
      const [a] = await tx
        .update(shifts)
        .set({ ...set, personId: swap.partnerId })
        .where(and(eq(shifts.id, from.id), eq(shifts.personId, swap.requesterId)))
        .returning({ id: shifts.id });
      const [b] = await tx
        .update(shifts)
        .set({ ...set, personId: swap.requesterId })
        .where(and(eq(shifts.id, to.id), eq(shifts.personId, swap.partnerId)))
        .returning({ id: shifts.id });
      if (!a || !b) {
        tx.rollback();
        return false;
      }
      return true;
    })
    .catch(() => false);
  if (!traded)
    return (await loadSwap(swap.id))?.status === "approved"
      ? { error: "That swap was already approved." }
      : { error: "A shift changed while approving. Nothing was swapped; try again." };
  await cancelSwapsFor([from.id, to.id], swap.id);
  const summary = `${line(from)} and ${line(to)}`;
  await audit("shift.swapped", `Approved a shift swap: ${summary}.`, { eventId: from.eventId, personId: swap.requesterId }, actor);
  await audit("shift.swapped", `Approved a shift swap: ${summary}.`, { eventId: to.eventId, personId: swap.partnerId }, actor);
  await notify(swap.requesterId, "changed", {
    subject: "Shift swap approved",
    text: `You're now on ${line(to)}.\n${line(from)} is off your schedule.`,
  });
  await notify(swap.partnerId, "changed", {
    subject: "Shift swap approved",
    text: `You're now on ${line(from)}.\n${line(to)} is off your schedule.`,
  });
  revalidatePath("/", "layout");
  return { ok: "Approved. The two shifts have traded." };
}

/** An administrator turning down an accepted swap. */
export async function declineSwap(_prev: Result, form: FormData): Promise<Result> {
  const admin = await requirePower("requests");
  const swap = await loadSwap(id.safeParse(form.get("id")).data ?? 0);
  if (!swap || swap.status !== "accepted") return { error: "That swap was already handled." };
  await requireHere(shifts, swap.fromShiftId);
  const db = await getDb();
  await db.update(shiftSwaps).set({ status: "declined", decidedAt: nowLocal() }).where(eq(shiftSwaps.id, swap.id));
  const [from, to] = await Promise.all([swapShift(swap.fromShiftId), swapShift(swap.toShiftId)]);
  if (from && to) {
    await audit(
      "shift.swap_declined",
      `Declined a shift swap: ${line(from)} and ${line(to)}.`,
      { eventId: from.eventId, personId: swap.requesterId },
      admin,
    );
    for (const pid of [swap.requesterId, swap.partnerId])
      await notify(pid, "changed", {
        subject: "Shift swap declined",
        text: `An administrator declined trading ${line(from)} and ${line(to)}. Your shifts stay as they were.`,
      });
  }
  revalidatePath("/", "layout");
  return { ok: "Swap declined." };
}
