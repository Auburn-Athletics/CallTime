// Helpers every group of actions uses: form parsing and the scheduler permission checks.
import "server-only";

import { homeDepartment, requireHere } from "@/lib/department";
import { and, asc, eq, inArray, isNull, ne, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, type Queryable } from "@/db";
import {
  events,
  employeeTypes,
  people,
  personPhotos,
  personPositions,
  personPositionShowTypes,
  personType,
  positions,
  shifts,
  timePunches,
} from "@/db/schema";
import { openPunch, shiftToClockInto } from "@/lib/data";
import { actingPerson } from "@/lib/schedule-link";
import { parseRate } from "@/lib/money";
import { rateField, rateKinds, startingHourly, type RateKind, BUILT_IN_RATES, isBuiltInRate } from "@/lib/pay";
import { audit } from "@/lib/audit";
import { isUniqueViolation } from "@/lib/db-errors";
import { EMAIL_TAKEN } from "@/lib/auth-rules";
import { canManageGames, canSchedule, PermissionError, requireRole, requirePower } from "@/lib/permissions";
import { nowWithOffset } from "@/lib/time";
import { birthdayOf, birthdayWithoutYear } from "@/lib/people";
import { endBreakAt } from "@/lib/clock";
import { isLocked, lockedMessage, lockedThrough, overlappingPunch, withPunchLock } from "@/lib/payroll-rules";
import { looksLikeItsType } from "@/lib/uploads";

export const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const id = z.coerce.number().int().positive();

// Permissions: every action below checks who is signed in (see lib/permissions).
// A crew member's My schedule link only views; their own changes need them signed in (see clockPerson).

export const OUT_OF_SCOPE = "That show type or position isn't in your Full-Time Staff permissions.";

export async function needGames(showTypeId: number | null) {
  const v = await requireRole("scheduler");
  if (!canManageGames(v, showTypeId)) throw new PermissionError(OUT_OF_SCOPE);
}

export async function needSchedule(showTypeId: number | null, positionId: number | null) {
  const v = await requireRole("scheduler");
  if (!canSchedule(v, showTypeId, positionId)) throw new PermissionError(OUT_OF_SCOPE);
}

export async function needShift(shiftId: number) {
  await requireHere(shifts, shiftId);
  const db = await getDb();
  const [row] = await db
    .select({ showTypeId: events.showTypeId, positionId: shifts.positionId })
    .from(shifts)
    .innerJoin(events, eq(events.id, shifts.eventId))
    .where(eq(shifts.id, shiftId));
  await needSchedule(row?.showTypeId ?? null, row?.positionId ?? null);
}

/** Timesheets (approving, changing or deleting clock-ins) are for administrators only (Jake, 2026-10-13). */
export async function needPunches() {
  return requirePower("timeClock");
}
export function fields(form: FormData) {
  return Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
}

/** A person's name, for activity entries. */
export async function personName(personId: number) {
  const db = await getDb();
  const [row] = await db.select({ firstName: people.firstName, lastName: people.lastName }).from(people).where(eq(people.id, personId));
  return row ? `${row.firstName} ${row.lastName}` : "someone";
}

/** A position's name, for activity entries. */
export async function positionName(positionId: number) {
  const db = await getDb();
  const [row] = await db.select({ name: positions.name }).from(positions).where(eq(positions.id, positionId));
  return row?.name ?? "position";
}

export type ClockResult = { error?: string; ok?: string } | null;

/**
 * Whose clock it is: whoever is signed in. A My schedule link only views (security review, 2026-11-18), so a
 * form from that page, which sends its token, also needs the link to be the signed-in person's own.
 */
export async function clockPerson(form: FormData) {
  return actingPerson(String(form.get("token") ?? ""));
}

/** Clears a shift's release when a scheduler changes who is on it. */
export const NOT_RELEASED = { releasedById: null, releasedAt: null, releaseNote: null, releasedTo: null };

/** A position's rates from their boxes (see rateField, plus a suffix); undefined if one isn't a dollar amount. */
export function formRates(form: FormData, suffix = "", at?: number): RateColumns | undefined {
  const read = (k: RateKind) => {
    const key = rateField(k) + suffix;
    return parseRate(String((at == null ? form.get(key) : form.getAll(key)[at]) ?? ""));
  };
  const [hourly, vb, linear, football, wepav] = BUILT_IN_RATES.map(read);
  if ([hourly, vb, linear, football, wepav].includes(undefined)) return undefined;
  // The department's own rate types (Payroll › Show Type Rates).
  const extra: Record<string, number> = {};
  for (const k of rateKinds().filter((k) => !isBuiltInRate(k))) {
    const cents = read(k);
    if (cents === undefined) return undefined;
    if (cents != null) extra[k] = cents;
  }
  return {
    hourlyRateCents: hourly!,
    vbRateCents: vb!,
    linearRateCents: linear!,
    footballRateCents: football!,
    wepAvRateCents: wepav!,
    extraRates: Object.keys(extra).length ? extra : null,
  };
}

/** Gives everyone approved for an hourly-only position its student or TES rate, by their type. */
export async function applyHourlyOnly(db: Queryable, positionId: number, rates: { hourlyRateCents: number | null; tesRateCents?: number | null }) {
  const tes = db.select({ id: people.id }).from(people).where(eq(people.type, "tes"));
  const clear = { vbRateCents: null, linearRateCents: null, footballRateCents: null, wepAvRateCents: null, extraRates: null };
  const a = await db
    .update(personPositions)
    .set({ hourlyRateCents: rates.tesRateCents ?? rates.hourlyRateCents, ...clear })
    .where(and(eq(personPositions.positionId, positionId), inArray(personPositions.personId, tes)))
    .returning();
  const b = await db
    .update(personPositions)
    .set({ hourlyRateCents: rates.hourlyRateCents, ...clear })
    .where(and(eq(personPositions.positionId, positionId), notInArray(personPositions.personId, tes)))
    .returning();
  return a.length + b.length;
}

/** An hourly-only position's student ("rate") and TES ("tes") hourly rates; undefined if one isn't a dollar amount. */
export function formHourlyOnly(form: FormData): (RateColumns & { tesRateCents: number | null }) | undefined {
  const student = parseRate(String(form.get("rate") ?? ""));
  const tes = parseRate(String(form.get("tes") ?? ""));
  if (student === undefined || tes === undefined) return undefined;
  return {
    hourlyRateCents: student,
    tesRateCents: tes,
    vbRateCents: null,
    linearRateCents: null,
    footballRateCents: null,
    wepAvRateCents: null,
    extraRates: null,
  };
}

export type RateColumns = {
  hourlyRateCents: number | null;
  vbRateCents: number | null;
  linearRateCents: number | null;
  footballRateCents: number | null;
  wepAvRateCents: number | null;
  extraRates: Record<string, number> | null;
};

/**
 * An administrator clocking a person in (linking the shift they are working, with its position and show type) or out
 * by hand. Which one is said by the button pressed (security review, 2026-11-18): a second tap, or a page opened before
 * someone else clocked them, used to do the opposite of what was meant.
 */
export async function clockInOrOut(personId: number, intent: "in" | "out", source: "self" | "scheduler"): Promise<ClockResult> {
  const db = await getDb();
  const { at, offset } = nowWithOffset();
  const name = await personName(personId);
  if (intent === "out") {
    const open = await openPunch(personId);
    if (!open) return { error: `${name} isn't on the clock.` };
    const through = await lockedThrough(open.departmentId);
    if (isLocked(open.clockIn, through)) return { error: lockedMessage(through!) };
    const [done] = await db
      .update(timePunches)
      .set({ clockOut: at, clockOutOffset: offset, ...(open.breakStartedAt ? endBreakAt(open, at) : {}) })
      .where(and(eq(timePunches.id, open.id), isNull(timePunches.clockOut)))
      .returning({ id: timePunches.id });
    if (!done) return { error: `${name} was already clocked out.` };
  } else {
    // Like crew clocking in: the shift under way or starting soon, and what they're working on it.
    const shiftId = await shiftToClockInto(personId, at);
    const [shift] = shiftId
      ? await db
          .select({ positionId: shifts.positionId, showTypeId: events.showTypeId })
          .from(shifts)
          .innerJoin(events, eq(events.id, shifts.eventId))
          .where(eq(shifts.id, shiftId))
      : [];
    const saved = await insertPunch({
      personId,
      shiftId,
      positionId: shift?.positionId ?? null,
      showTypeId: shift?.showTypeId ?? null,
      clockIn: at,
      clockInOffset: offset,
      source,
    });
    if (saved === "open") return { error: `${name} is already on the clock.` };
    if (saved === "overlap") return { error: `${name} already has clock time that runs past now. Fix that first.` };
  }
  if (source === "scheduler") await audit(`punch.${intent}`, `Clocked ${name} ${intent} by hand.`, { personId });
  revalidatePath("/time-clock", "layout");
  return { ok: intent === "in" ? `Clocked ${name} in.` : `Clocked ${name} out.` };
}

export async function savePhoto(personId: number, form: FormData) {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return;
  if (!PHOTO_TYPES.includes(file.type)) throw new Error("Profile pictures must be JPEG, PNG, WebP, or GIF");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("Profile pictures must be under 4 MB");
  const data = new Uint8Array(await file.arrayBuffer());
  // Security review (2027-01-01): the browser's word for the file's type isn't trusted (src/lib/uploads.ts),
  // same as Shared Files; this used to only check that, never the bytes themselves.
  if (!looksLikeItsType(file.type, data)) throw new Error("That doesn't look like a real JPEG, PNG, WebP, or GIF file.");
  const db = await getDb();
  const updatedAt = new Date().toISOString().slice(0, 19).replace("T", " ");
  await db
    .insert(personPhotos)
    .values({ personId, contentType: file.type, data, updatedAt })
    .onConflictDoUpdate({ target: personPhotos.personId, set: { contentType: file.type, data, updatedAt } });
}

/**
 * The person form's fields with their employee type (Staff › Employee Types): the picked
 * type sets what they work like, so the student checks above follow the department's type.
 */
export async function personFields(form: FormData) {
  const raw: Record<string, unknown> = fields(form);
  const db = await getDb();
  const types = await db.select().from(employeeTypes).orderBy(asc(employeeTypes.sortOrder), asc(employeeTypes.id));
  const pickedId = Number(raw.employeeTypeId);
  const picked = types.find((t) => t.id === pickedId) ?? types.find((t) => t.worksLike === raw.type);
  if (picked) raw.type = picked.worksLike;
  return { ...personInput.parse(raw), employeeTypeId: picked?.id ?? null };
}

/**
 * Saves a clock-in: "open" when the person already has one open (two taps, or two phones, at once), "overlap" when
 * it would overlap clock time they already have (security review, 2026-11-18). Checked under a lock on the person.
 */
export async function insertPunch(values: typeof timePunches.$inferInsert): Promise<"ok" | "open" | "overlap"> {
  // Looked up first: a query outside the transaction below can wait on it.
  const departmentId = values.departmentId ?? (await homeDepartment(values.personId));
  try {
    return await withPunchLock(values.personId, async (tx) => {
      if (await overlappingPunch(tx, { personId: values.personId, clockIn: values.clockIn, clockOut: values.clockOut ?? null })) return "overlap";
      // With a shift, show type or position the database uses theirs instead (migration 0056).
      await tx.insert(timePunches).values({ ...values, departmentId });
      return "ok";
    });
  } catch (error) {
    if (isUniqueViolation(error)) return "open";
    throw error;
  }
}

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export const personInput = z
  .object({
    firstName: z.string().trim().min(1, "First name is required"),
    lastName: z.string().trim().min(1, "Last name is required"),
    email: z.string().trim().email("Enter a valid email"),
    phone: optional,
    bannerId: optional,
    // Optional (2026-10-19, collect only what's needed). Month and day only (security review,
    // 2026-11-18): any year that comes in is dropped (src/lib/people.ts BIRTHDAY_YEAR).
    birthday: z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Pick a month and day")
      .optional()
      .transform((v) => birthdayWithoutYear(v)),
    birthdayMonth: z.string().optional(),
    birthdayDay: z.string().optional(),
    graduationMonth: z
      .string()
      .regex(/^(\d{4}-\d{2})?$/)
      .optional(),
    joinedOn: z
      .string()
      .regex(/^(\d{4}-\d{2}-\d{2})?$/)
      .optional()
      .transform((v) => v || undefined),
    type: z.enum(personType.enumValues),
  })
  .refine((p) => p.type !== "student" || (p.bannerId && /^\d{9}$/.test(p.bannerId)), {
    message: "Students need a 9-digit Banner ID",
    path: ["bannerId"],
  })
  .refine((p) => !p.bannerId || /^\d{9}$/.test(p.bannerId), { message: "A Banner ID is 9 digits", path: ["bannerId"] })
  .refine((p) => p.type !== "student" || !!p.graduationMonth, {
    message: "Students need an expected graduation date",
    path: ["graduationMonth"],
  })
  // Banner IDs and graduation dates are for students only (Jake, 2026-10-14).
  // Both blank (no birthday), or a month and a day that exists.
  .refine((p) => (!p.birthdayMonth && !p.birthdayDay) || !!birthdayOf(p.birthdayMonth, p.birthdayDay), {
    message: "Pick both the month and the day of your birthday",
    path: ["birthdayDay"],
  })
  .transform(({ birthdayMonth, birthdayDay, ...p }) =>
    birthdayMonth != null || birthdayDay != null ? { ...p, birthday: birthdayOf(birthdayMonth, birthdayDay) } : p,
  )
  .transform(({ graduationMonth, ...p }) =>
    p.type === "student" ? { ...p, graduationDate: `${graduationMonth}-01` } : { ...p, bannerId: null, graduationDate: null },
  );

/**
 * Saves the positions a person can work and the show levels (show types) for
 * each: "levels" values like "12:3" from Position assignments, or, from Add
 * person, every picked position on every picked show type.
 */
export async function saveQualifications(personId: number, form: FormData, db: Queryable, departmentId: number | null) {
  const positionIds = [...new Set(form.getAll("positionIds").map((v) => id.parse(v)))];
  // Only this department's positions are on the form: the ones they have in another department stay.
  const here =
    departmentId == null
      ? null
      : new Set((await db.select({ id: positions.id }).from(positions).where(eq(positions.departmentId, departmentId))).map((p) => p.id));
  if (here && positionIds.some((p) => !here.has(p))) throw new Error("That position belongs to another department.");
  const levels = form.has("levelsSent")
    ? form
        .getAll("levels")
        .map((v) => String(v).split(":").map(Number))
        .filter(([p, t]) => positionIds.includes(p) && Number.isInteger(t) && t > 0)
    : positionIds.flatMap((p) => form.getAll("showTypeIds").map((t) => [p, id.parse(t)]));
  // Positions they keep keep their pay rate; new ones start at the position's rate.
  const had = await db.select().from(personPositions).where(eq(personPositions.personId, personId));
  const dropped = had.filter((h) => !positionIds.includes(h.positionId) && (!here || here.has(h.positionId))).map((h) => h.positionId);
  if (dropped.length) {
    await db.delete(personPositions).where(and(eq(personPositions.personId, personId), inArray(personPositions.positionId, dropped)));
  }
  const added = positionIds.filter((pid) => !had.some((h) => h.positionId === pid));
  if (added.length) {
    const rates = await db.select().from(positions).where(inArray(positions.id, added));
    const [who] = await db.select({ type: people.type }).from(people).where(eq(people.id, personId));
    await db.insert(personPositions).values(
      added.map((positionId) => {
        const r = rates.find((r) => r.id === positionId);
        if (r?.hourlyOnly)
          return {
            personId,
            positionId,
            hourlyRateCents: startingHourly(r, who?.type),
            vbRateCents: null,
            linearRateCents: null,
            footballRateCents: null,
            wepAvRateCents: null,
            extraRates: null,
          };
        return {
          personId,
          positionId,
          hourlyRateCents: r?.hourlyRateCents ?? null,
          vbRateCents: r?.vbRateCents ?? null,
          linearRateCents: r?.linearRateCents ?? null,
          footballRateCents: r?.footballRateCents ?? null,
          wepAvRateCents: r?.wepAvRateCents ?? null,
          extraRates: r?.extraRates ?? null,
        };
      }),
    );
  }
  await db.delete(personPositionShowTypes).where(eq(personPositionShowTypes.personId, personId));
  if (levels.length) {
    await db
      .insert(personPositionShowTypes)
      .values(levels.map(([positionId, showTypeId]) => ({ personId, positionId, showTypeId })))
      .onConflictDoNothing();
  }
}

export { EMAIL_TAKEN };

/** Whether someone else (not deleted) already uses this email, in any capitals: one email, one person (security review, 2026-11-18). */
export async function emailTaken(email: string, exceptId?: number) {
  const db = await getDb();
  const [other] = await db
    .select({ id: people.id })
    .from(people)
    .where(and(sql`lower(${people.email}) = ${email.trim().toLowerCase()}`, isNull(people.removedAt), exceptId ? ne(people.id, exceptId) : undefined))
    .limit(1);
  return !!other;
}
