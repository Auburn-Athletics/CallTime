"use server";

import { currentDepartmentId, requireHere, requirePeopleHere, tagTransaction } from "@/lib/department";
import { and, eq, gt, inArray, isNull, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { people, personPositions, personPositionShowTypes, positions, shifts, showTypePositions, showTypes, unavailability } from "@/db/schema";
import { startingHourly } from "@/lib/pay";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/permissions";
import { rateChanges } from "@/lib/payroll-rules";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { nowLocal, today } from "@/lib/time";
import { joinCode, newJoinCode } from "@/lib/settings";
import { allowFromAddress } from "@/lib/rate-limit";

import { optional, id, personName, formRates, RateColumns, savePhoto, personFields, saveQualifications, NOT_RELEASED } from "./shared";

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
  // Their rates before, so the activity log shows each change (security review, 2026-11-18).
  const had = await db.select().from(personPositions).where(eq(personPositions.personId, personId));
  await db.transaction(async (tx) => {
    await saveQualifications(personId, form, tx, departmentId);
    for (const [positionId, r] of rates) {
      await tx
        .update(personPositions)
        .set(r)
        .where(and(eq(personPositions.personId, personId), eq(personPositions.positionId, positionId)));
    }
  });
  const names = new Map((await db.select({ id: positions.id, name: positions.name }).from(positions)).map((p) => [p.id, p.name]));
  const kept = new Set((await db.select().from(personPositions).where(eq(personPositions.personId, personId))).map((r) => r.positionId));
  const changes = [
    ...[...rates].flatMap(([pid, r]) => {
      const before = had.find((h) => h.positionId === pid);
      const changed = before && rateChanges(before, r);
      return changed ? [`${names.get(pid)} ${changed}`] : [];
    }),
    ...positionIds.filter((pid) => !had.some((h) => h.positionId === pid)).map((pid) => `added ${names.get(pid)}`),
    ...had.filter((h) => !kept.has(h.positionId)).map((h) => `removed ${names.get(h.positionId)}`),
  ];
  await audit(
    "person.positions",
    `Changed ${await personName(personId)}'s positions and pay rates (${positionIds.length} positions)${changes.length ? `: ${changes.join("; ")}` : ""}.`,
    { personId },
  );
  revalidatePath("/", "layout");
  return { ok: "Saved." };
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
    // The people_schedule_link trigger (drizzle/0062) updates its hash and starts its year over.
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
