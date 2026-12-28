"use server";

import { features } from "@/lib/features";
import { currentDepartmentId, requireHere, requirePeopleHere, tagTransaction } from "@/lib/department";
import { and, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import {
  availabilitySlots,
  birthdayWishes,
  departmentMembers,
  leaveRequests,
  loginCodes,
  notificationOptOuts,
  notifications,
  passkeys,
  passwords,
  people,
  personCertifications,
  personPhotos,
  personPositions,
  personPositionShowTypes,
  positions,
  pushSubscriptions,
  shifts,
  showTypePositions,
  showTypes,
  twoStep,
  staffNotes,
  unavailability,
} from "@/db/schema";
import { startingHourly } from "@/lib/pay";
import { audit } from "@/lib/audit";
import { isAdmin, PermissionError, requireRole, viewer } from "@/lib/permissions";
import { newCalendarToken } from "@/lib/calendar-feed";
import { rateChanges } from "@/lib/payroll-rules";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { nowLocal, today } from "@/lib/time";
import { joinCode, newJoinCode } from "@/lib/settings";
import { allowFromAddress } from "@/lib/rate-limit";
import { MAX_STAFF_NOTE } from "@/lib/data/staff-notes";

import { optional, id, personName, formRates, RateColumns, savePhoto, personFields, saveQualifications, NOT_RELEASED, emailTaken } from "./shared";

export async function createPerson(form: FormData) {
  await requireRole("admin");
  const data = await personFields(form);
  if (!form.getAll("positionIds").length) throw new Error("Pick at least one position.");
  if (await emailTaken(data.email)) redirect("/staff/new?error=email");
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
  // Dec 1 list (Jake): say the person was added. "Add and Add Another" comes back to a fresh form with the note.
  redirect(form.get("then") === "another" ? `/staff/new?added=${person.id}` : `/staff/${person.id}?added=1`);
}

export async function updatePerson(form: FormData) {
  await requireRole("admin");
  const personId = id.parse(form.get("id"));
  await requirePeopleHere(personId);
  const data = await personFields(form);
  // An administrator changes someone's email directly, but one email belongs to one person (security review, 2026-11-18).
  if (await emailTaken(data.email, personId)) redirect(`/staff/${personId}/edit?error=email`);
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
      return changed ? [`${names.get(pid)}: ${changed} rate changed`] : [];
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
    throw new Error("This sign-up link is out of date. Ask your supervisor for the new one.");
  if (!(await allowFromAddress("join", 5, 3600, { failClosed: true }))) throw new Error("Too many sign-ups from here. Try again in an hour.");
  const db = await getDb();
  const waiting = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.approved, false), eq(people.joinedOn, today())))
    .limit(JOINS_PER_DAY);
  if (waiting.length >= JOINS_PER_DAY) throw new Error("Too many sign-ups today. Try again tomorrow, or ask your supervisor to add you.");
  const data = await personFields(form);
  // On the join link every field is required, the picture and phone number too (Jake, 2026-10-14).
  if ((data.phone ?? "").replace(/\D/g, "").length < 10) throw new Error("Enter your phone number");
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) throw new Error("Add a profile picture");
  if (await emailTaken(data.email)) throw new Error("That email is already on a CallTime profile. Ask your supervisor to help you sign in.");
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
  // Stays on the profile: the page refreshes in place and a toast confirms (Dec 28 walkthrough: no confirmation).
  revalidatePath("/", "layout");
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

type Tx = Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];

/**
 * What Delete does to a person (security review, 2026-11-18). Their row stays, with first and last
 * name, Banner ID and employee ID, so past shifts, clock-ins, time sheets and the Payroll › Pay Period
 * downloads of past periods still add up and still match the university's payroll records (those
 * downloads list both IDs; only administrators and the Payroll role see them). Everything else
 * personal is erased: contact details, birthday, graduation, notes, photo, sign-in (password,
 * passkeys, 2-step keys, codes, push devices), notification settings, availability, leave notes, certification
 * card files and messages. Shifts still to come become open spots. See README › Data retention.
 */
async function scrubPeople(tx: Tx, ids: number[], now: string) {
  if (!ids.length) return;
  await tx
    .update(people)
    .set({
      active: false,
      removedAt: now,
      email: null,
      phone: null,
      birthday: null,
      showBirthday: false,
      graduationDate: null,
      notes: null,
      quietFrom: null,
      quietTo: null,
      locationConsentAt: null,
      // A new random link, so an old My schedule link or calendar feed stops working.
      scheduleToken: sql`replace(gen_random_uuid()::text, '-', '')`, // one each
    })
    .where(inArray(people.id, ids));
  for (const table of [
    personPhotos,
    passwords,
    passkeys,
    twoStep,
    loginCodes,
    pushSubscriptions,
    notificationOptOuts,
    availabilitySlots,
    notifications,
    unavailability,
    staffNotes,
  ])
    await tx.delete(table).where(inArray(table.personId, ids));
  await tx.delete(birthdayWishes).where(inArray(birthdayWishes.toPersonId, ids));
  await tx.update(leaveRequests).set({ notes: null }).where(inArray(leaveRequests.personId, ids));
  await tx
    .update(personCertifications)
    .set({ proof: null, proofName: null, proofType: null, note: null })
    .where(inArray(personCertifications.personId, ids));
  await tx
    .update(shifts)
    .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
    .where(and(inArray(shifts.personId, ids), gt(shifts.startsAt, now)));
}

/**
 * Deletes someone who was made inactive: they leave the Staff lists and their personal details are
 * erased (scrubPeople above), while their name and payroll IDs stay on past shifts and pay periods.
 * Only for inactive people, so it takes two steps.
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
  // Kept for reports (Jake, 2026-10-15): their name and payroll IDs stay; personal details are erased.
  const now = nowLocal();
  await db.transaction((tx) => scrubPeople(tx, [personId], now));
  await audit("person.deleted", `Deleted ${person.firstName} ${person.lastName} from staff (name kept in reports, personal details erased).`);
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
  await requirePeopleHere(...ids);
  const db = await getDb();
  const now = nowLocal();
  const gone = await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(and(inArray(people.id, ids), eq(people.active, false), isNull(people.removedAt)));
    await scrubPeople(
      tx,
      rows.map((r) => r.id),
      now,
    );
    return rows;
  });
  if (gone.length)
    await audit(
      "person.deleted",
      `Deleted ${gone.length} inactive ${gone.length === 1 ? "person" : "people"} from staff (names kept in reports, personal details erased): ${gone.map((p) => `${p.firstName} ${p.lastName}`).join(", ")}.`,
    );
  revalidatePath("/", "layout");
}

/**
 * Admin settings › Your Data › Clear Staff (Jake, 2026-10-29): before real sign-ups, deletes everyone
 * in this department but the administrator doing it, the same way as Delete on Staff. Typing DELETE
 * confirms it. Someone who also belongs to another department is only taken out of this one, and
 * their shifts still to come here become open spots (security review, 2026-11-18: it used to
 * reach every department).
 */
export async function clearStaff(_prev: { error?: string; ok?: string } | null, form: FormData) {
  const me = await requireRole("admin");
  if (String(form.get("confirm") ?? "").trim() !== "DELETE") return { error: "Type DELETE to confirm." };
  const db = await getDb();
  const departmentId = (await currentDepartmentId()) ?? 1;
  const now = nowLocal();
  const gone = await db.transaction(async (tx) => {
    const here = await tx
      .select({ id: departmentMembers.personId })
      .from(departmentMembers)
      .innerJoin(people, eq(people.id, departmentMembers.personId))
      .where(and(eq(departmentMembers.departmentId, departmentId), ne(people.id, me.id), isNull(people.removedAt)));
    const ids = here.map((r) => r.id);
    if (!ids.length) return [];
    const elsewhere = new Set(
      (
        await tx
          .select({ id: departmentMembers.personId })
          .from(departmentMembers)
          .where(and(inArray(departmentMembers.personId, ids), ne(departmentMembers.departmentId, departmentId)))
      ).map((r) => r.id),
    );
    const leaveOnly = ids.filter((x) => elsewhere.has(x));
    if (leaveOnly.length) {
      await tx.delete(departmentMembers).where(and(eq(departmentMembers.departmentId, departmentId), inArray(departmentMembers.personId, leaveOnly)));
      await tx
        .update(shifts)
        .set({ personId: null, status: "open", seenAt: null, publishedAt: null, ...NOT_RELEASED })
        .where(and(eq(shifts.departmentId, departmentId), inArray(shifts.personId, leaveOnly), gt(shifts.startsAt, now)));
    }
    await scrubPeople(
      tx,
      ids.filter((x) => !elsewhere.has(x)),
      now,
    );
    return ids;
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
  const refused = await db.transaction(async (tx) => {
    // The last active administrator can't be disabled (security review, 2026-11-18). The administrators' rows are
    // locked so two administrators disabling each other at the same moment can't both pass and leave nobody.
    if (!active) {
      const admins = await tx
        .select({ id: people.id })
        .from(people)
        .where(and(eq(people.role, "admin"), eq(people.active, true)))
        .orderBy(people.id)
        .for("update");
      if (admins.some((a) => a.id === personId) && !admins.some((a) => a.id !== personId)) return true;
    }
    await tx
      .update(people)
      .set(active ? { active, removedAt: null } : { active })
      .where(eq(people.id, personId));
    return false;
  });
  if (refused) return;
  await audit(active ? "person.enabled" : "person.disabled", `${active ? "Enabled" : "Disabled"} ${await personName(personId)}'s account.`, {
    personId,
  });
  revalidatePath("/", "layout");
}

/**
 * Private staff notes (Jake, 2026-11-20): the Notes box on Staff › Employees and on a profile. Schedulers and
 * administrators only; employees never see them. Saving an empty box deletes the note.
 */
export async function saveStaffNote(
  _prev: { error?: string; ok?: string; body?: string } | null,
  form: FormData,
): Promise<{ error?: string; ok?: string; body?: string }> {
  const me = await requireRole("scheduler");
  if (me.role === "scheduler" && !features().staffContact) return { error: "An administrator turned off Staff Notes for full-time staff." };
  const personId = id.parse(form.get("personId"));
  await requirePeopleHere(personId);
  const body = String(form.get("body") ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (body.length > MAX_STAFF_NOTE) return { error: `Notes can be up to ${MAX_STAFF_NOTE.toLocaleString()} characters.` };
  const db = await getDb();
  const [person] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(eq(people.id, personId), isNull(people.removedAt)));
  if (!person) return { error: "That person isn't on Staff anymore." };
  const departmentId = (await currentDepartmentId()) ?? 1;
  const name = await personName(personId);
  if (!body) {
    const gone = await db
      .delete(staffNotes)
      .where(and(eq(staffNotes.departmentId, departmentId), eq(staffNotes.personId, personId)))
      .returning({ id: staffNotes.id });
    // The note itself never goes in the activity log, which more people can read.
    if (gone.length) await audit("person.notes", `Cleared ${name}'s staff notes.`, { personId });
  } else {
    const by = { updatedById: me.id, updatedByName: `${me.firstName} ${me.lastName}`, updatedAt: nowLocal() };
    await db
      .insert(staffNotes)
      .values({ departmentId, personId, body, ...by })
      .onConflictDoUpdate({ target: [staffNotes.departmentId, staffNotes.personId], set: { body, ...by } });
    await audit("person.notes", `Updated ${name}'s staff notes.`, { personId });
  }
  revalidatePath("/staff");
  revalidatePath(`/staff/${personId}`);
  return { ok: "Saved", body };
}

/**
 * Gives someone a new My schedule link, for when the old one was shared or forwarded. The old link (and the
 * older calendar feed built on it) stops working right away; their synced calendar link isn't changed.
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

/**
 * Gives someone a new synced calendar link (Jake, 2026-11-20), for when the old one was shared. Anyone may reset
 * their own (Profile); administrators may reset anyone's (Staff page). The old link stops working right away, so
 * calendars subscribed to it stop updating until the new one is added.
 */
export async function resetCalendarLink(form: FormData) {
  const me = await viewer();
  if (!me) throw new PermissionError();
  const raw = form.get("id");
  const personId = raw ? id.parse(raw) : me.id;
  if (personId !== me.id) {
    await requireRole("admin");
    await requirePeopleHere(personId);
  }
  await newCalendarToken(personId);
  await audit(
    "person.calendar_reset",
    personId === me.id ? "Reset their own calendar link." : `Reset ${await personName(personId)}'s calendar link.`,
    {
      personId,
    },
  );
  revalidatePath(personId === me.id ? "/profile" : `/staff/${personId}`);
}

/**
 * Whose unavailable days a scheduler may change (security review, 2026-11-18): people in this department,
 * and for a scheduler only crew who work a show type or position they schedule. Administrators: anyone here.
 */
async function requireUnavailabilityScope(personId: number) {
  const me = await requireRole("scheduler");
  await requirePeopleHere(personId);
  if (isAdmin(me)) return;
  const db = await getDb();
  const [byPosition, byShowType] = await Promise.all([
    me.positionIds.size
      ? db
          .select({ id: personPositions.personId })
          .from(personPositions)
          .where(and(eq(personPositions.personId, personId), inArray(personPositions.positionId, [...me.positionIds])))
          .limit(1)
      : [],
    me.showTypeIds.size
      ? db
          .select({ id: personPositionShowTypes.personId })
          .from(personPositionShowTypes)
          .where(and(eq(personPositionShowTypes.personId, personId), inArray(personPositionShowTypes.showTypeId, [...me.showTypeIds])))
          .limit(1)
      : [],
  ]);
  if (!byPosition.length && !byShowType.length)
    throw new PermissionError("You can only change days for crew in the show types and positions you schedule.");
}

export async function addUnavailable(form: FormData) {
  const personId = id.parse(form.get("personId"));
  await requireUnavailabilityScope(personId);
  const day = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .parse(form.get("day"));
  const reason = optional.parse(form.get("reason") ?? "");
  const db = await getDb();
  await db.insert(unavailability).values({ personId, day, reason }).onConflictDoNothing();
  revalidatePath(`/staff/${personId}`);
}

/** Days from approved leave stay until the leave itself is taken back (Leave › Take back approval). */
export async function removeUnavailable(form: FormData) {
  await requireRole("scheduler");
  const rowId = id.parse(form.get("id"));
  const db = await getDb();
  const [row] = await db.select().from(unavailability).where(eq(unavailability.id, rowId));
  if (!row) return;
  await requireUnavailabilityScope(row.personId);
  if (row.leaveRequestId != null) throw new Error("That day is from approved leave. Use Take back approval on the Leave tab to free it.");
  await db.delete(unavailability).where(and(eq(unavailability.id, rowId), isNull(unavailability.leaveRequestId)));
  revalidatePath(`/staff/${row.personId}`);
}
