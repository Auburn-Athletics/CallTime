import "server-only";
import { and, eq, gt, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { appSettings, departmentMembers, people, personPositions, timePunches } from "@/db/schema";
import { departmentForNew } from "@/lib/department";
import { isAdmin, type Viewer } from "@/lib/permissions";
import { money } from "@/lib/money";
import { rateKinds, rateName, ratesOf } from "@/lib/pay";
import { nowLocal } from "@/lib/time";

// Rules that keep the hours sent to payroll honest (security review, 2026-11-18):
// - Nobody approves or changes their own time, leave, pickups or swaps (the only administrator in the department
//   excepted, so payroll can still run).
// - One person's clock times never overlap, checked while holding a lock on that person so two saves at once can't both pass.
// - Once payroll is sent, an administrator closes the pay period and its clock times can't be changed until it's reopened.

/**
 * Whether `v` may approve or change records belonging to these people: always for other people's; for their own only
 * when they're an administrator and no other active administrator is in the department to do it instead.
 */
export async function mayActOnOwn(v: Pick<Viewer, "id" | "role">, personIds: (number | null | undefined)[]) {
  if (!personIds.includes(v.id)) return true;
  if (!isAdmin(v)) return false;
  return !(await anotherAdmin(v));
}

/** Whether the department this request works in has an active administrator besides `v`. */
async function anotherAdmin(v: Pick<Viewer, "id">) {
  const departmentId = await departmentForNew();
  const db = await getDb();
  const [row] = await db
    .select({ id: people.id })
    .from(departmentMembers)
    .innerJoin(people, eq(people.id, departmentMembers.personId))
    .where(and(eq(departmentMembers.departmentId, departmentId), eq(departmentMembers.role, "admin"), eq(people.active, true), ne(people.id, v.id)))
    .limit(1);
  return !!row;
}

export const OWN_TIME = "You can't approve or change your own clock time. Ask another administrator.";

// Overlapping clock times

/** Any lock key for punches (pg_advisory_xact_lock's first number); the second is the person's id. */
const PUNCH_LOCK = 727301;

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs `work` in a transaction that holds a lock on this person's clock times until it ends, so two saves at once
 * (two taps, two administrators) are checked one after the other. Look anything else up before calling: a query
 * outside the transaction can wait on it.
 */
export async function withPunchLock<T>(personId: number, work: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${PUNCH_LOCK}, ${personId})`);
    return work(tx);
  });
}

/**
 * Another clock-in of this person's that overlaps clock-in to clock-out, if there is one. One still on the clock counts
 * as running until now, and so does the one being checked when it has no clock-out. Back to back (one ends when the
 * next starts) isn't an overlap.
 */
export async function overlappingPunch(
  tx: Tx,
  p: { personId: number; clockIn: string; clockOut: string | null; exceptId?: number },
  now = nowLocal(),
) {
  const end = p.clockOut ?? (now > p.clockIn ? now : p.clockIn);
  const theirEnd: SQL = sql`greatest(${now}::timestamp, ${timePunches.clockIn})`;
  const [row] = await tx
    .select({ id: timePunches.id, clockIn: timePunches.clockIn, clockOut: timePunches.clockOut })
    .from(timePunches)
    .where(
      and(
        eq(timePunches.personId, p.personId),
        p.exceptId ? ne(timePunches.id, p.exceptId) : undefined,
        lt(timePunches.clockIn, end),
        or(gt(timePunches.clockOut, p.clockIn), and(isNull(timePunches.clockOut), sql`${theirEnd} > ${p.clockIn}::timestamp`)),
      ),
    )
    .limit(1);
  return row ?? null;
}

// Closing a pay period

const lockKey = (departmentId: number) => `payrollLockedThrough:${departmentId}`;

/** The last day of the latest closed pay period in a department (YYYY-MM-DD), or null when none is closed. */
export async function lockedThrough(departmentId: number): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, lockKey(departmentId)));
  return row && /^\d{4}-\d{2}-\d{2}$/.test(row.value) ? row.value : null;
}

/** Saves (or, with null, clears) the day pay periods are closed through. */
export async function setLockedThrough(departmentId: number, day: string | null) {
  const db = await getDb();
  const key = lockKey(departmentId);
  if (day == null) await db.delete(appSettings).where(eq(appSettings.key, key));
  else
    await db
      .insert(appSettings)
      .values({ key, value: day })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: day } });
}

const undoKey = (departmentId: number) => `${lockKey(departmentId)}:undo`;

/**
 * Undo Close Pay Period (Dec 2 list, Jake): what pay periods were closed through just before the last close or reopen,
 * kept in a setting (no table). `{ day: null }` means none were closed then; null means there is nothing to undo.
 */
export async function lockUndo(departmentId: number): Promise<{ day: string | null } | null> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, undoKey(departmentId)));
  if (!row) return null;
  return { day: /^\d{4}-\d{2}-\d{2}$/.test(row.value) ? row.value : null };
}

/** Remembers the previous closed-through day (or "none") so the last change can be undone, or forgets it with `undefined`. */
export async function setLockUndo(departmentId: number, day: string | null | undefined) {
  const db = await getDb();
  const key = undoKey(departmentId);
  if (day === undefined) await db.delete(appSettings).where(eq(appSettings.key, key));
  else
    await db
      .insert(appSettings)
      .values({ key, value: day ?? "none" })
      .onConflictDoUpdate({ target: appSettings.key, set: { value: day ?? "none" } });
}

/** Who last closed or reopened pay periods here, and when (Nov 27 list, Jake): from the activity log. */
export async function lastLockChange(): Promise<{ by: string | null; at: string; closed: boolean } | null> {
  const { listAudit } = await import("@/lib/audit");
  const entries = await listAudit({ q: "pay periods", limit: 20 });
  const last = entries.find((e) => e.action === "payroll.closed" || e.action === "payroll.reopened");
  return last ? { by: last.actorName, at: last.at, closed: last.action === "payroll.closed" } : null;
}

/** Whether a clock-in at `clockIn` falls in a closed pay period. */
export const isLocked = (clockIn: string, through: string | null) => through != null && clockIn.slice(0, 10) <= through;

export const lockedMessage = (through: string) =>
  `Pay periods through ${through} are closed because payroll was sent. An administrator can reopen them on Payroll › Pay Period.`;

// Pay rates

/** Which of these positions the person holds (Staff › Position assignments). */
export async function heldPositions(personId: number, positionIds: number[]) {
  if (!positionIds.length) return [];
  const db = await getDb();
  const rows = await db
    .select({ positionId: personPositions.positionId })
    .from(personPositions)
    .where(and(eq(personPositions.personId, personId), inArray(personPositions.positionId, positionIds)));
  return rows.map((r) => r.positionId);
}

export const OWN_RATE = "You can't change the pay for a position you work yourself. Ask an administrator.";
export const APPLY_TO_STAFF = "Only administrators can give a rate to everyone who already has the position.";

type Rates = Parameters<typeof ratesOf>[0] & { tesRateCents?: number | null };
const cents = (n: number | null | undefined) => (n == null ? "no rate" : money(n));

/**
 * What changed between two sets of rates, for the activity log: "Digital from $12.50 to $14.00, VB from no rate to
 * $10.00". An hourly-only position's are "student" and "TES". Empty when nothing changed.
 */
export function rateChanges(before: Rates | null | undefined, after: Rates, hourlyOnly = false) {
  const pairs: [string, number | null | undefined, number | null | undefined][] = hourlyOnly
    ? [
        ["student", before?.hourlyRateCents, after.hourlyRateCents],
        ["TES", before?.tesRateCents, after.tesRateCents],
      ]
    : rateKinds().map((k) => [rateName(k), ratesOf(before)[k], ratesOf(after)[k]]);
  return pairs
    .filter(([, a, b]) => (a ?? null) !== (b ?? null))
    .map(([name, a, b]) => `${name} from ${cents(a)} to ${cents(b)}`)
    .join(", ");
}
