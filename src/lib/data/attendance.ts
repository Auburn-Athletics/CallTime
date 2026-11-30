import "server-only";
import { inDepartment } from "@/lib/department";
import { and, asc, eq, gte, isNotNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, personPhotos, positions, shifts } from "@/db/schema";
import { rules } from "@/lib/rules";
import { hoursBetween } from "@/lib/time";
import { clocksIn } from "@/lib/employee-types";
import { listPeople } from "./catalog";
import { punchesBetween } from "./punches";
import { isTardy, termOf, type Term } from "@/lib/tardies";

/** One late arrival, no-show or excused absence (Jake, 2026-11-13). */
export type AttendanceItem = {
  kind: "late" | "no_show" | "excused";
  personId: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  /** When the shift started. */
  at: string;
  title: string | null;
  positionName: string | null;
  /** Minutes late, for a late arrival. */
  minutes: number | null;
  note: string | null;
};

export type AttendanceSummary = {
  personId: number;
  firstName: string;
  lastName: string;
  photoVersion: string | null;
  late: number;
  noShow: number;
  excused: number;
  items: AttendanceItem[];
};

/** Minutes a clock-in came after its shift started, when that's past the "late after" rule (as on the Time Clock). */
export const minutesLate = (shiftStart: string | null, clockIn: string) => {
  if (!shiftStart || clockIn <= shiftStart) return 0;
  const m = Math.round(hoursBetween(shiftStart, clockIn) * 60);
  return m > rules().lateAfter ? m : 0;
};

/** One tardy: a clock-in in the Late Clock-Ins range (2 to 10 minutes) after call time (Jake, 2026-11-13). */
export type Tardy = { punchId: number; minutes: number; title: string | null; shiftStart: string; clockIn: string };

/** Minutes after its shift started a clock-in came, with no "late after" cutoff (0 when on time or early). */
export const minutesAfterStart = (shiftStart: string, clockIn: string) =>
  clockIn > shiftStart ? Math.round(hoursBetween(shiftStart, clockIn) * 60) : 0;

/** One person's tardies in the semester `day` falls in, oldest first. Three in a semester sends a warning (src/lib/tardy-warning.ts). */
export async function tardiesInTerm(personId: number, day: string): Promise<{ term: Term; tardies: Tardy[] }> {
  const term = termOf(day);
  const { lateReportFrom: from, lateReportTo: to } = rules();
  const punches = await punchesBetween(term.from, term.end, { personId });
  const tardies = punches
    .filter((p) => p.shiftStart)
    .map((p) => ({
      punchId: p.id,
      minutes: minutesAfterStart(p.shiftStart!, p.clockIn),
      title: p.title,
      shiftStart: p.shiftStart!,
      clockIn: p.clockIn,
    }))
    .filter((t) => isTardy(t.minutes, { from, to }))
    .sort((a, b) => a.clockIn.localeCompare(b.clockIn));
  return { term, tardies };
}

/**
 * Everyone's late arrivals (from clock-ins), no-shows and excused absences (marked by an administrator)
 * for shifts that started in [fromDay, toDay), optionally for one person. Newest first.
 */
export async function attendanceItems(fromDay: string, toDay: string, personId?: number): Promise<AttendanceItem[]> {
  const db = await getDb();
  const [punches, marked] = await Promise.all([
    punchesBetween(fromDay, toDay, { personId }),
    db
      .select({
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        photoVersion: personPhotos.updatedAt,
        at: shifts.startsAt,
        title: events.title,
        positionName: positions.name,
        attendance: shifts.attendance,
        note: shifts.attendanceNote,
      })
      .from(shifts)
      .innerJoin(people, eq(people.id, shifts.personId))
      .innerJoin(events, eq(events.id, shifts.eventId))
      .innerJoin(positions, eq(positions.id, shifts.positionId))
      .leftJoin(personPhotos, eq(personPhotos.personId, people.id))
      .where(
        and(
          isNotNull(shifts.attendance),
          gte(shifts.startsAt, `${fromDay} 00:00:00`),
          lt(shifts.startsAt, `${toDay} 00:00:00`),
          personId ? eq(shifts.personId, personId) : undefined,
          await inDepartment(events.departmentId),
        ),
      )
      .orderBy(asc(shifts.startsAt)),
  ]);
  // Full-time staff don't clock in, so they're never late or marked (Nov 30 list, Jake).
  const staff = new Map((await listPeople({ includeInactive: true })).map((p) => [p.id, p.type]));
  const clocks = (id: number) => clocksIn(staff.get(id));
  const late: AttendanceItem[] = punches
    .filter((p) => clocks(p.personId))
    .flatMap((p) => {
      const minutes = minutesLate(p.shiftStart, p.clockIn);
      return minutes
        ? [
            {
              kind: "late" as const,
              personId: p.personId,
              firstName: p.firstName,
              lastName: p.lastName,
              photoVersion: p.photoVersion,
              at: p.shiftStart!,
              title: p.title,
              positionName: p.positionName,
              minutes,
              note: null,
            },
          ]
        : [];
    });
  const missed: AttendanceItem[] = marked
    .filter((m) => clocks(m.personId))
    .map(({ attendance, ...m }) => ({ ...m, kind: attendance!, minutes: null }));
  return [...late, ...missed].sort((a, b) => b.at.localeCompare(a.at));
}

/** The same, one row per person, most no-shows then most late first. */
export async function attendanceByPerson(fromDay: string, toDay: string): Promise<AttendanceSummary[]> {
  const byPerson = new Map<number, AttendanceSummary>();
  for (const item of await attendanceItems(fromDay, toDay)) {
    const row = byPerson.get(item.personId) ?? {
      personId: item.personId,
      firstName: item.firstName,
      lastName: item.lastName,
      photoVersion: item.photoVersion,
      late: 0,
      noShow: 0,
      excused: 0,
      items: [],
    };
    if (item.kind === "late") row.late++;
    else if (item.kind === "no_show") row.noShow++;
    else row.excused++;
    row.items.push(item);
    byPerson.set(item.personId, row);
  }
  return [...byPerson.values()].sort(
    (a, b) => b.noShow - a.noShow || b.late - a.late || `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`),
  );
}
