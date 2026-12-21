import "server-only";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, shifts, timeCorrections, timePunches } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { addDays } from "@/lib/time";

/** How many days back someone can ask to fix a clock-out. Older ones are for an administrator to fix on Manage Time Sheets. */
export const CORRECTION_DAYS = 14;

export type MyPunch = { id: number; clockIn: string; clockOut: string | null; title: string | null; requested: string | null };

/** The signed-in person's own clock-ins from the last two weeks, newest first, with any clock-out they already asked for. */
export async function myRecentPunches(personId: number, day: string): Promise<MyPunch[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: timePunches.id,
      clockIn: timePunches.clockIn,
      clockOut: timePunches.clockOut,
      title: events.title,
      requested: sql<
        string | null
      >`(select c.clock_out_at from time_corrections c where c.punch_id = ${timePunches.id} and c.status = 'open' limit 1)`,
    })
    .from(timePunches)
    .leftJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .leftJoin(events, eq(events.id, shifts.eventId))
    .where(and(eq(timePunches.personId, personId), gte(timePunches.clockIn, `${addDays(day, -CORRECTION_DAYS)} 00:00:00`)))
    .orderBy(desc(timePunches.clockIn));
  return rows;
}

export type OpenCorrection = {
  id: number;
  personId: number;
  firstName: string;
  lastName: string;
  punchId: number | null;
  clockIn: string | null;
  clockOut: string | null;
  asked: string;
  note: string | null;
  title: string | null;
  createdAt: string;
};

/** Clock-out requests waiting on an administrator, oldest first. */
export async function openCorrections(): Promise<OpenCorrection[]> {
  const db = await getDb();
  return db
    .select({
      id: timeCorrections.id,
      personId: timeCorrections.personId,
      firstName: people.firstName,
      lastName: people.lastName,
      punchId: timeCorrections.punchId,
      clockIn: timePunches.clockIn,
      clockOut: timePunches.clockOut,
      asked: timeCorrections.clockOutAt,
      note: timeCorrections.note,
      title: events.title,
      createdAt: timeCorrections.createdAt,
    })
    .from(timeCorrections)
    .innerJoin(people, eq(people.id, timeCorrections.personId))
    .leftJoin(timePunches, eq(timePunches.id, timeCorrections.punchId))
    .leftJoin(shifts, eq(shifts.id, timePunches.shiftId))
    .leftJoin(events, eq(events.id, shifts.eventId))
    .where(and(eq(timeCorrections.status, "open"), await inDepartment(timeCorrections.departmentId)))
    .orderBy(asc(timeCorrections.createdAt));
}

export async function openCorrectionCount() {
  const db = await getDb();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(timeCorrections)
    .where(and(eq(timeCorrections.status, "open"), await inDepartment(timeCorrections.departmentId)));
  return row?.n ?? 0;
}
