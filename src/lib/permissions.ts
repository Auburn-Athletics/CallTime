import "server-only";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { schedulerPositions, schedulerShowTypes, type Role } from "@/db/schema";
import { currentPerson } from "@/lib/session";
import { listPositions, listShowTypes } from "@/lib/data";
import { schedulerPublish } from "@/lib/settings";

// Who may do what:
// - Employee: their own profile, schedule (My schedule) and availability.
// - Scheduler: an employee who also schedules, and approves clock-outs, for the
//   show types and positions in their scope. A show type in scope covers all
//   of its positions; a position in scope covers it in every show type.
// - Administrator: everything, including payroll, staff, show types and roles.
// - Publishing: administrators; schedulers what Admin settings allows (publishCheck).

export type Viewer = NonNullable<Awaited<ReturnType<typeof currentPerson>>> & { showTypeIds: Set<number>; positionIds: Set<number> };

const RANK: Record<Role, number> = { employee: 0, scheduler: 1, admin: 2 };

export const ROLE_LABEL: Record<Role, string> = { employee: "Employee", scheduler: "Scheduler", admin: "Administrator" };

/** The show types and positions someone schedules (set when they're a scheduler). */
export async function schedulerScope(personId: number) {
  const db = await getDb();
  const [st, pos] = await Promise.all([
    db.select({ id: schedulerShowTypes.showTypeId }).from(schedulerShowTypes).where(eq(schedulerShowTypes.personId, personId)),
    db.select({ id: schedulerPositions.positionId }).from(schedulerPositions).where(eq(schedulerPositions.personId, personId)),
  ]);
  return { showTypeIds: st.map((r) => r.id), positionIds: pos.map((r) => r.id) };
}

/** The signed-in person with their scheduler scope, or null. */
export async function viewer(): Promise<Viewer | null> {
  const me = await currentPerson();
  if (!me) return null;
  if (me.role !== "scheduler") return { ...me, showTypeIds: new Set(), positionIds: new Set() };
  const scope = await schedulerScope(me.id);
  return { ...me, showTypeIds: new Set(scope.showTypeIds), positionIds: new Set(scope.positionIds) };
}

export const atLeast = (v: Pick<Viewer, "role"> | null, role: Role) => !!v && RANK[v.role] >= RANK[role];
export const isAdmin = (v: Pick<Viewer, "role"> | null) => v?.role === "admin";

/** May add, edit or delete games of this show type (and their shift boxes). */
export function canManageGames(v: Viewer | null, showTypeId: number | null) {
  if (isAdmin(v)) return true;
  return v?.role === "scheduler" && showTypeId != null && v.showTypeIds.has(showTypeId);
}

/** May crew, or approve clock-outs for, this position on a game of this show type. */
export function canSchedule(v: Viewer | null, showTypeId: number | null, positionId: number | null) {
  if (isAdmin(v)) return true;
  if (v?.role !== "scheduler") return false;
  return (showTypeId != null && v.showTypeIds.has(showTypeId)) || (positionId != null && v.positionIds.has(positionId));
}

/**
 * For pages: signed-in people below `role` are sent somewhere they can use
 * (their dashboard).
 */
export async function requirePage(role: Role): Promise<Viewer> {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (atLeast(v, role)) return v;
  redirect("/");
}

export class PermissionError extends Error {
  constructor(message = "You don't have permission to do that.") {
    super(message);
  }
}

/** For server actions and downloads: throws unless the signed-in person is at least `role`. */
export async function requireRole(role: Role): Promise<Viewer> {
  const v = await viewer();
  if (!v || !atLeast(v, role)) throw new PermissionError();
  return v;
}

/**
 * Who may publish what: administrators publish everything; schedulers publish what Admin settings ›
 * Scheduling › Scheduler Publishing allows (to start, trainings and Office Hours; Jake, 2026-10-21),
 * and only within what they schedule. Returns a check for one shift's show type and position.
 */
export async function publishCheck(v: Viewer | null): Promise<(showTypeId: number | null, positionId: number) => boolean> {
  if (isAdmin(v)) return () => true;
  if (v?.role !== "scheduler") return () => false;
  const [types, positions, rules] = await Promise.all([listShowTypes(), listPositions(), schedulerPublish()]);
  const allowedTypes = new Set(rules.showTypeIds ?? types.filter((t) => /train/i.test(t.name)).map((t) => t.id));
  const hourly = new Set(rules.hourlyOnly ? positions.filter((p) => p.hourlyOnly).map((p) => p.id) : []);
  return (showTypeId, positionId) =>
    canSchedule(v, showTypeId, positionId) && ((showTypeId != null && allowedTypes.has(showTypeId)) || hourly.has(positionId));
}
