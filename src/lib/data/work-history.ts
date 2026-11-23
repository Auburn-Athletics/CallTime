import "server-only";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { people, workHistory } from "@/db/schema";
import { inDepartment } from "@/lib/department";

// Work History (Jake, 2026-11-23): shifts worked before CallTime, imported from Humanity. Read for the
// person's profile, Hours worked and Achievements; never for the Schedule, Payroll or the Time Clock.

export type HistoryShift = {
  id: number;
  day: string;
  startsAt: string | null;
  endsAt: string | null;
  minutes: number;
  positionName: string;
  showTypeName: string;
  title: string;
  location: string;
  source: string;
};

/** Someone's imported shifts, newest first. */
export async function workHistoryFor(personId: number): Promise<HistoryShift[]> {
  const db = await getDb();
  return db
    .select({
      id: workHistory.id,
      day: workHistory.day,
      startsAt: workHistory.startsAt,
      endsAt: workHistory.endsAt,
      minutes: workHistory.minutes,
      positionName: workHistory.positionName,
      showTypeName: workHistory.showTypeName,
      title: workHistory.title,
      location: workHistory.location,
      source: workHistory.source,
    })
    .from(workHistory)
    .where(and(eq(workHistory.personId, personId), await inDepartment(workHistory.departmentId)))
    .orderBy(desc(workHistory.day), desc(workHistory.startsAt), desc(workHistory.id));
}

/** How many imported shifts and hours someone has before a day. */
export async function historyTotals(personId: number, beforeDay: string) {
  const db = await getDb();
  const [row] = await db
    .select({ shifts: sql<number>`count(*)::int`, minutes: sql<number>`coalesce(sum(${workHistory.minutes}), 0)::int` })
    .from(workHistory)
    .where(and(eq(workHistory.personId, personId), lt(workHistory.day, beforeDay)));
  return { shifts: row?.shifts ?? 0, hours: (row?.minutes ?? 0) / 60 };
}

/** Imported shifts, for counting toward Achievements: when each ended (or its day, when it has no times). */
export async function historyWorked(fromDay: string) {
  const db = await getDb();
  return db
    .select({
      id: workHistory.id,
      personId: workHistory.personId,
      positionId: workHistory.positionId,
      positionName: workHistory.positionName,
      showTypeId: workHistory.showTypeId,
      showTypeName: workHistory.showTypeName,
      endsAt: sql<string>`coalesce(to_char(${workHistory.endsAt}, 'YYYY-MM-DD HH24:MI:SS'), to_char(${workHistory.day}, 'YYYY-MM-DD') || ' 23:59:59')`,
    })
    .from(workHistory)
    .where(sql`${workHistory.day} >= ${fromDay}`);
}

/** Past imports, newest first, so an administrator can see and undo them. */
export async function historyImports() {
  const db = await getDb();
  return db
    .select({
      batch: workHistory.batch,
      importedAt: sql<string>`to_char(max(${workHistory.importedAt}), 'YYYY-MM-DD HH24:MI:SS')`,
      by: sql<string | null>`max(${people.firstName} || ' ' || ${people.lastName})`,
      shifts: sql<number>`count(*)::int`,
      people: sql<number>`count(distinct ${workHistory.personId})::int`,
      from: sql<string>`to_char(min(${workHistory.day}), 'YYYY-MM-DD')`,
      to: sql<string>`to_char(max(${workHistory.day}), 'YYYY-MM-DD')`,
    })
    .from(workHistory)
    .leftJoin(people, eq(people.id, workHistory.importedById))
    .where(await inDepartment(workHistory.departmentId))
    .groupBy(workHistory.batch)
    .orderBy(desc(sql`max(${workHistory.importedAt})`))
    .limit(20);
}
