import "server-only";
import { isClockInType, isStaffShiftType, isTrainingType } from "@/lib/positions";
import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { customRoles, people, schedulerPositions, schedulerShowTypes, type Role } from "@/db/schema";
import { isPower, type CustomRole, type Power } from "@/lib/role-powers";
import { currentPerson } from "@/lib/session";
import { currentDepartmentId, membership } from "@/lib/department";
import { getPerson, getPhotoVersion, listShowTypes } from "@/lib/data";
import { adminTwoStepRule, schedulerPublish } from "@/lib/settings";
import { adminTwoStepState, type AdminTwoStepState } from "@/lib/admin-two-step";
import { effectiveSignInMethod } from "@/lib/auth";
import { today } from "@/lib/time";

// Who may do what:
// - Employee: their own profile, schedule (My schedule) and availability.
// - Scheduler: an employee who also schedules, and approves clock-outs, for the
//   show types and positions in their scope. A show type in scope covers all
//   of its positions; a position in scope covers it in every show type.
// - Administrator: everything, including payroll, staff, show types and roles.
// - Publishing: administrators; schedulers what Admin settings allows (publishCheck).
// - Roles the department adds (Jake, 2026-10-21) start from Employee or Scheduler; one
//   built on Scheduler can also do the administrator jobs picked for it (`can`).

export type Viewer = NonNullable<Awaited<ReturnType<typeof currentPerson>>> & {
  showTypeIds: Set<number>;
  positionIds: Set<number>;
  /** The added role's name, if they have one. */
  roleName: string | null;
  /** Administrator jobs their added role may do. */
  powers: Set<Power>;
  /**
   * Require 2-Step for Administrators (Dec 23 2026): "due" is a reminder before the start date; "blocked" means
   * their administrator access is paused (role shows as employee) until they turn on 2-Step Sign-In or Face ID.
   */
  twoStep?: { state: Exclude<AdminTwoStepState, "ok">; startsOn: string | null };
};

const RANK: Record<Role, number> = { employee: 0, scheduler: 1, admin: 2 };

export const ROLE_LABEL: Record<Role, string> = { employee: "Employee", scheduler: "Full-Time Staff", admin: "Administrator" };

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
  const person = await currentPerson();
  if (!person) return null;
  // Their role is the one they have in the department they're working in (departments, phase 2).
  return viewerOf(person, (await currentDepartmentId()) ?? 1);
}

/**
 * See What They See (Jake, 2026-11-26): the view an administrator previews of one employee or scheduler in their
 * department, for showing a page read-only. Null for anyone else asking, for administrators, and for people who
 * are turned off or not in the department. Never use it to decide what someone may do: that's always viewer().
 */
export async function previewViewer(personId: number): Promise<Viewer | null> {
  const me = await viewer();
  if (!isAdmin(me) || !Number.isInteger(personId) || personId === me!.id) return null;
  const found = await getPerson(personId, { here: true });
  if (!found || !found.active || !found.approved || found.removedAt) return null;
  const db = await getDb();
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  const them = await viewerOf({ ...person, photoVersion: await getPhotoVersion(personId) }, (await currentDepartmentId()) ?? 1);
  return them.role === "admin" ? null : them;
}

async function viewerOf(person: NonNullable<Awaited<ReturnType<typeof currentPerson>>>, departmentId: number): Promise<Viewer> {
  const member = await membership(person.id, departmentId);
  let me = { ...person, role: member?.role ?? person.role, customRoleId: member ? member.customRoleId : person.customRoleId, departmentId };
  // Require 2-Step for Administrators: once it's on and the start date has come, an administrator who signs in with
  // only an emailed code works as an employee until they turn on 2-Step Sign-In or Face ID (Profile › Sign-In).
  let twoStep: Viewer["twoStep"];
  if (me.role === "admin") {
    const rule = await adminTwoStepRule();
    if (rule.on) {
      const state = adminTwoStepState(rule, today(), (await effectiveSignInMethod(me.id)) !== "email");
      if (state !== "ok") twoStep = { state, startsOn: rule.startsOn };
      if (state === "blocked") me = { ...me, role: "employee", customRoleId: null };
    }
  }
  const role = me.customRoleId != null && me.role !== "admin" ? await customRoleOf(me.customRoleId) : null;
  // An added role counts only while it's built on the role they have.
  const added = role && role.base === me.role ? role : null;
  const extra = {
    twoStep,
    roleName: added?.name ?? null,
    powers: new Set(me.role === "scheduler" ? (added?.powers ?? []).filter(isPower) : []),
  };
  if (me.role !== "scheduler") return { ...me, ...extra, showTypeIds: new Set(), positionIds: new Set() };
  const scope = await schedulerScope(me.id);
  return { ...me, ...extra, showTypeIds: new Set(scope.showTypeIds), positionIds: new Set(scope.positionIds) };
}

/** The roles the department added (Admin settings › Roles), by name. */
export async function listCustomRoles(): Promise<CustomRole[]> {
  const db = await getDb();
  const rows = await db.select().from(customRoles).orderBy(asc(customRoles.name));
  return rows.map((r) => ({ id: r.id, name: r.name, base: r.base === "scheduler" ? "scheduler" : "employee", powers: r.powers.filter(isPower) }));
}

async function customRoleOf(id: number) {
  const db = await getDb();
  const [row] = await db.select().from(customRoles).where(eq(customRoles.id, id));
  return row ?? null;
}

/** Administrators, or someone whose added role may do this administrator job. */
// Full-time staff approve releases, pickups and swaps for the show types and positions they schedule (walkthrough,
// Dec 7, Jake: let them see releases and requests for their areas). Each action still checks canSchedule.
export const can = (v: Pick<Viewer, "role" | "powers"> | null, power: Power) =>
  isAdmin(v) || !!v?.powers.has(power) || (power === "requests" && v?.role === "scheduler");

/** For pages: people who can't do `power` go to their dashboard. */
export async function requirePagePower(power: Power): Promise<Viewer> {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (can(v, power)) return v;
  // Its own page says why (Nov 27 list, Jake), instead of the Dashboard with a banner.
  redirect(await noAccess("admin"));
}

/** For server actions and downloads: throws unless the signed-in person can do `power`. */
export async function requirePower(power: Power): Promise<Viewer> {
  const v = await viewer();
  if (!v || !can(v, power)) throw new PermissionError();
  return v;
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
  redirect(await noAccess(role));
}

/** Where a page someone can't open sends them: the No Access page, naming the page they tried. */
async function noAccess(need: Role) {
  const { headers } = await import("next/headers");
  const from = (await headers()).get("x-pathname");
  return `/no-access?need=${need}${from ? `&from=${encodeURIComponent(from)}` : ""}`;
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
 * Which games someone may delete (Nov 27 list, Jake): administrators any; schedulers only the trainings they
 * oversee, never a game or broadcast. Returns a check for one game's show type.
 */
export async function deleteCheck(v: Viewer | null): Promise<(showTypeId: number | null) => boolean> {
  if (isAdmin(v)) return () => true;
  if (v?.role !== "scheduler") return () => false;
  const ok = new Set((await listShowTypes()).filter(isStaffShiftType).map((t) => t.id));
  return (showTypeId) => showTypeId != null && ok.has(showTypeId) && canManageGames(v, showTypeId);
}

/**
 * Which shifts someone may add or change as a whole (Dec 1 list, Jake): administrators any; Full-Time Staff only Training
 * or Clock-In shifts (like Office Hours - CLOCK IN) they oversee, never a game or broadcast. Returns a check for one
 * show type, used by Add Training, Add Office Hours - CLOCK IN and the schedule's Edit button.
 */
export async function staffShiftCheck(v: Viewer | null): Promise<(showTypeId: number | null) => boolean> {
  if (isAdmin(v)) return () => true;
  if (v?.role !== "scheduler") return () => false;
  const ok = new Set((await listShowTypes()).filter(isStaffShiftType).map((t) => t.id));
  return (showTypeId) => showTypeId != null && ok.has(showTypeId) && canManageGames(v, showTypeId);
}

/**
 * Who may publish what: administrators publish everything; schedulers publish what Admin settings ›
 * Scheduling › Scheduler Publishing allows (to start, trainings and Office Hours; Jake, 2026-10-21),
 * and only within what they schedule. Returns a check for one shift's show type and position.
 */
export async function publishCheck(v: Viewer | null): Promise<(showTypeId: number | null, positionId: number) => boolean> {
  if (isAdmin(v)) return () => true;
  if (v?.role !== "scheduler") return () => false;
  // An added role with Publish Schedules publishes everything they schedule.
  if (v.powers.has("publish")) return (showTypeId, positionId) => canSchedule(v, showTypeId, positionId);
  // Schedulers publish only the training positions they oversee (Nov 27 list, Jake): a training show type that
  // Admin settings allows, and a shift they schedule. Clock-In shifts (Office Hours - CLOCK IN) too (Dec 1 list, Jake).
  // Games stay with an administrator.
  const [types, rules] = await Promise.all([listShowTypes(), schedulerPublish()]);
  const training = types.filter(isTrainingType).map((t) => t.id);
  const clockIn = types.filter(isClockInType).map((t) => t.id);
  const allowedTypes = new Set([...(rules.showTypeIds ?? training).filter((id) => training.includes(id)), ...clockIn]);
  return (showTypeId, positionId) => canSchedule(v, showTypeId, positionId) && showTypeId != null && allowedTypes.has(showTypeId);
}
