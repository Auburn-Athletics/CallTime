import "server-only";
import { inDepartment } from "@/lib/department";
import { and, asc, eq, gte, isNotNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { events, people, personPhotos, positions, shifts } from "@/db/schema";
import { rules } from "@/lib/rules";
import { hoursBetween } from "@/lib/time";
import { punchesBetween } from "./punches";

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
  const late: AttendanceItem[] = punches.flatMap((p) => {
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
  const missed: AttendanceItem[] = marked.map(({ attendance, ...m }) => ({ ...m, kind: attendance!, minutes: null }));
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
