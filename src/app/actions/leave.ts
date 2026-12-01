"use server";

import { requirePeopleHere } from "@/lib/department";
import { rules } from "@/lib/rules";
import { and, eq, gt, gte, isNotNull, lt } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { features } from "@/lib/features";
import { z } from "zod";
import { getDb } from "@/db";
import { people, leaveRequests, shifts, unavailability } from "@/db/schema";
import { actingPerson, signInFirst } from "@/lib/schedule-link";
import { audit } from "@/lib/audit";
import { can, PermissionError, requireRole, viewer, requirePower } from "@/lib/permissions";
import { mayActOnOwn } from "@/lib/payroll-rules";
import { notify, notifyAdmins } from "@/lib/notify";
import { addDays, formatDay, nowLocal } from "@/lib/time";

import { id, personName } from "./shared";

// Leave

/**
 * A leave request from the Leave tab (person picked) or a crew member's My
 * schedule page (the signed-in person, whose link it is). It waits for an admin to approve.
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
  const me = token ? null : await requireRole("scheduler");
  // From a My schedule page it must be the signed-in person's own (security review, 2026-11-18).
  const personId = token ? (await actingPerson(token))?.id : parsed.data.personId;
  if (!personId) return { error: token ? signInFirst("request leave") : "Pick the employee." };
  // Schedulers handle only their own leave; other people's goes through an administrator (Nov 27 list, Jake).
  if (me && !can(me, "leave") && personId !== me.id) return { error: "Only an administrator can request leave for someone else." };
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
  if (token) revalidatePath(`/my/${token}`, "layout");
  revalidatePath("/my", "layout");
  return { ok: "Leave request sent. An administrator will approve it." };
}

/** "Nov 20" or "Nov 20 – Nov 22", for leave messages. */
const leaveDates = (l: { startDay: string; endDay: string }) =>
  l.startDay === l.endDay ? formatDay(`${l.startDay} 00:00:00`) : `${formatDay(`${l.startDay} 00:00:00`)} – ${formatDay(`${l.endDay} 00:00:00`)}`;

/** Nobody decides their own leave (security review, 2026-11-18), unless they're the department's only administrator. */
const OWN_LEAVE = "You can't approve or deny your own leave. Ask another administrator.";

/** Approves leave: every day in it becomes unavailable for that person. */
export async function approveLeave(form: FormData) {
  const me = await requirePower("leave");
  const leaveId = id.parse(form.get("id"));
  const db = await getDb();
  const [leave] = await db.select().from(leaveRequests).where(eq(leaveRequests.id, leaveId));
  if (!leave) return;
  await requirePeopleHere(leave.personId); // an administrator of any of their departments (Jake, 2026-11-01)
  if (!(await mayActOnOwn(me, [leave.personId]))) throw new PermissionError(OWN_LEAVE);
  if (leave.status === "approved") return;
  await markLeaveApproved(leave);
  // The person hears the answer, as with pickups and swaps (Jake, 2026-11-17).
  // Shifts they already have in it stay theirs, so say so and point to My Leave (review, 2026-11-26).
  const kept = await shiftsDuringLeave(leave);
  await notify(leave.personId, "changed", {
    subject: "Leave approved",
    text:
      `Your leave for ${leaveDates(leave)} was approved. Those days are marked unavailable.` +
      (kept
        ? ` You're still on ${kept === 1 ? "1 shift" : `${kept} shifts`} during it. Release or swap ${kept === 1 ? "it" : "them"} from the Leave tab.`
        : ""),
  });
  await audit("leave.approved", `Approved ${await personName(leave.personId)}'s leave, ${leave.startDay} to ${leave.endDay}.`, {
    personId: leave.personId,
  });
  revalidatePath("/", "layout");
}

/** How many published, not-yet-started shifts the person has inside their leave. */
async function shiftsDuringLeave(leave: { personId: number; startDay: string; endDay: string }) {
  const db = await getDb();
  const rows = await db
    .select({ id: shifts.id })
    .from(shifts)
    .where(
      and(
        eq(shifts.personId, leave.personId),
        isNotNull(shifts.publishedAt),
        gte(shifts.startsAt, `${leave.startDay} 00:00:00`),
        lt(shifts.startsAt, `${addDays(leave.endDay, 1)} 00:00:00`),
        gt(shifts.startsAt, nowLocal()),
      ),
    );
  return rows.length;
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
  const me = await requirePower("leave");
  const leaveId = id.parse(form.get("id"));
  const db = await getDb();
  const [asked] = await db
    .select({ personId: leaveRequests.personId, status: leaveRequests.status })
    .from(leaveRequests)
    .where(eq(leaveRequests.id, leaveId));
  if (asked) await requirePeopleHere(asked.personId);
  if (asked && !(await mayActOnOwn(me, [asked.personId]))) throw new PermissionError(OWN_LEAVE);
  const leave = await db.transaction(async (tx) => {
    const [leave] = await tx.update(leaveRequests).set({ status: "denied", decidedAt: nowLocal() }).where(eq(leaveRequests.id, leaveId)).returning();
    await tx.delete(unavailability).where(eq(unavailability.leaveRequestId, leaveId));
    return leave;
  });
  if (leave) {
    const takenBack = asked?.status === "approved";
    await notify(leave.personId, "changed", {
      subject: takenBack ? "Leave approval taken back" : "Leave not approved",
      text: takenBack
        ? `Your approved leave for ${leaveDates(leave)} was taken back, so those days are open again. Talk to an administrator if you have questions.`
        : `Your leave for ${leaveDates(leave)} wasn't approved. Talk to an administrator if you have questions.`,
    });
    await audit("leave.denied", `Denied ${await personName(leave.personId)}'s leave, ${leave.startDay} to ${leave.endDay}.`, {
      personId: leave.personId,
    });
  }
  revalidatePath("/", "layout");
}

/**
 * An employee takes back their own leave request (Dec 1 list, Jake): one that's still waiting, or one already
 * approved that hasn't ended. The days it marked unavailable open up again, and administrators are told.
 */
export async function cancelLeave(leaveId: number, token?: string): Promise<{ error?: string; ok?: string }> {
  const me = await actingPerson(token);
  if (!me) return { error: signInFirst("cancel leave") };
  const db = await getDb();
  const [leave] = await db
    .select()
    .from(leaveRequests)
    .where(eq(leaveRequests.id, id.parse(leaveId)));
  if (!leave || leave.personId !== me.id) return { error: "That leave request isn't yours to cancel." };
  if (leave.status === "cancelled") return { ok: "That leave was already cancelled." };
  if (leave.status === "denied") return { error: "That request was denied, so there's nothing to cancel." };
  if (leave.endDay < nowLocal().slice(0, 10)) return { error: "That leave is over, so it can't be cancelled." };
  const wasApproved = leave.status === "approved";
  await db.transaction(async (tx) => {
    await tx.update(leaveRequests).set({ status: "cancelled", decidedAt: nowLocal() }).where(eq(leaveRequests.id, leave.id));
    await tx.delete(unavailability).where(eq(unavailability.leaveRequestId, leave.id));
  });
  const name = await personName(me.id);
  await notifyAdmins(
    "leave_asked",
    {
      subject: `${name} cancelled ${wasApproved ? "approved " : ""}leave`,
      text: `${name} cancelled their ${wasApproved ? "approved " : ""}leave for ${leaveDates(leave)}.${wasApproved ? " Those days are open for shifts again." : ""}`,
      sender: name,
    },
    me.id,
  );
  await audit("leave.cancelled", `${name} cancelled their ${wasApproved ? "approved " : ""}leave, ${leave.startDay} to ${leave.endDay}.`, {
    personId: me.id,
  });
  revalidatePath("/", "layout");
  return { ok: wasApproved ? "Approved leave cancelled. Those days are open for shifts again." : "Leave request cancelled." };
}
