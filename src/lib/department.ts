import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { and, asc, eq, inArray, sql, type Column, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import { departmentMembers, departments } from "@/db/schema";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session-token";

/**
 * Departments, phase 2 (2026-11-01; plan: /mnt/project-files/plans/departments-plan.md).
 * Management pages (Schedule, Staff, Payroll, Admin settings) show only the department you're in;
 * personal pages (My schedule, availability, leave, time clock) cover all of a person's departments.
 * Auburn has one department, so this is always department 1 there for now.
 */

/** The department someone picked (the switcher, phase 3). Only honored when they belong to it. */
export const DEPT_COOKIE = "crew_dept";

/**
 * The department this request works in: the one picked if the signed-in person belongs to it, else
 * their first; the site's first department for someone signed out. null outside a request (timed
 * jobs), which then cover the whole school.
 */
export const currentDepartmentId = cache(async (): Promise<number | null> => {
  let jar: Awaited<ReturnType<typeof cookies>>;
  try {
    jar = await cookies();
  } catch {
    return null;
  }
  const db = await getDb();
  const personId = readSessionToken(jar.get(SESSION_COOKIE)?.value);
  if (personId) {
    const mine = await myDepartmentIds(personId);
    if (mine.length) {
      const asked = Number(jar.get(DEPT_COOKIE)?.value);
      return mine.includes(asked) ? asked : mine[0];
    }
  }
  const [first] = await db.select({ id: departments.id }).from(departments).orderBy(asc(departments.id)).limit(1);
  return first?.id ?? 1;
});

/** The departments someone belongs to, first one first. */
export async function myDepartmentIds(personId: number): Promise<number[]> {
  const db = await getDb();
  const rows = await db
    .select({ id: departmentMembers.departmentId })
    .from(departmentMembers)
    .where(eq(departmentMembers.personId, personId))
    .orderBy(asc(departmentMembers.departmentId));
  return rows.map((r) => r.id);
}

/** Their role in a department (null when they aren't in it). */
export async function membership(personId: number, departmentId: number) {
  const db = await getDb();
  const rows = await db.select().from(departmentMembers).where(eq(departmentMembers.personId, personId));
  return rows.find((r) => r.departmentId === departmentId) ?? null;
}

/** A where-clause limiting a department table to this request's department (nothing outside a request). */
export async function inDepartment(column: Column): Promise<SQL | undefined> {
  const id = await currentDepartmentId();
  return id == null ? undefined : eq(column, id);
}

/** The department new rows go into. */
export async function departmentForNew(): Promise<number> {
  return (await currentDepartmentId()) ?? 1;
}

/**
 * Inside a transaction: people added or given a role in it join this department (the
 * people_home_membership trigger reads it; migration 0056). Look the department up with
 * currentDepartmentId() before the transaction starts: a query outside the transaction can wait on it.
 */
export async function tagTransaction(tx: { execute: (query: SQL) => Promise<unknown> }, id: number | null) {
  if (id != null) await tx.execute(sql`select set_config('calltime.department_id', ${String(id)}, true)`);
}

/** Where someone's own new rows go (a clock-in with no shift): this request's department if they're in it, else their first. */
export async function homeDepartment(personId: number): Promise<number> {
  const mine = await myDepartmentIds(personId);
  const current = await currentDepartmentId();
  if (current != null && mine.includes(current)) return current;
  return mine[0] ?? current ?? 1;
}

/** A where-clause for people who belong to this request's department (nothing outside a request). */
export async function peopleInDepartment(personId: Column): Promise<SQL | undefined> {
  const id = await currentDepartmentId();
  if (id == null) return undefined;
  const db = await getDb();
  return inArray(personId, db.select({ id: departmentMembers.personId }).from(departmentMembers).where(eq(departmentMembers.departmentId, id)));
}

type DepartmentTable = PgTable & { id: PgColumn; departmentId: PgColumn };

/** Whether every one of these rows is in this request's department (always, outside a request). Blank ids are skipped. */
export async function allHere(table: DepartmentTable, ids: (number | null | undefined)[]): Promise<boolean> {
  const id = await currentDepartmentId();
  const wanted = [...new Set(ids.filter((n): n is number => typeof n === "number" && n > 0))];
  if (id == null || !wanted.length) return true;
  const db = await getDb();
  const found = await db
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(inArray(table.id, wanted), eq(table.departmentId, id)));
  return found.length === wanted.length;
}

/**
 * Stops an action handed a game, shift, show type, position or other row from another department
 * (a changed form, or an old page after switching departments).
 */
export async function requireHere(table: DepartmentTable, ...ids: (number | null | undefined)[]) {
  if (!(await allHere(table, ids))) throw new Error("That belongs to another department. Switch to it first.");
}

/** The same for people: each one has to belong to this request's department. */
export async function requirePeopleHere(...personIds: (number | null | undefined)[]) {
  const id = await currentDepartmentId();
  const wanted = [...new Set(personIds.filter((n): n is number => typeof n === "number" && n > 0))];
  if (id == null || !wanted.length) return;
  const db = await getDb();
  const found = await db
    .select({ id: departmentMembers.personId })
    .from(departmentMembers)
    .where(and(eq(departmentMembers.departmentId, id), inArray(departmentMembers.personId, wanted)));
  if (found.length !== wanted.length) throw new Error("That person isn't in this department. Switch to their department first.");
}
