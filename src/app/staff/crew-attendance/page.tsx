import Link from "next/link";
import { and, eq, gte, inArray, lt, or } from "drizzle-orm";
import { getDb } from "@/db";
import { events, shifts } from "@/db/schema";
import { Avatar, Empty, PageHeader, Tally } from "@/components/ui";
import { inDepartment } from "@/lib/department";
import { attendanceByPerson } from "@/lib/data";
import { features } from "@/lib/features";
import { isAdmin, requirePage } from "@/lib/permissions";
import { rules } from "@/lib/rules";
import { termOf } from "@/lib/tardies";
import { today } from "@/lib/time";
import { AttendanceLine } from "@/app/reports/attendance";
import { StaffTabs } from "../tabs";

export const metadata = { title: "Crew Attendance" };

/**
 * Crew Attendance (Dec 21 list, Jake): each Full-Time Staff member sees who on their own crews was late, a no-show or
 * excused this semester, without any pay. Administrators see everyone. "Their crews" means people who worked a shift
 * in a show type or position they schedule.
 */
export default async function CrewAttendancePage() {
  const me = await requirePage("scheduler");
  const admin = isAdmin(me);
  const term = termOf(today());
  const rows = features().clockIn ? await attendanceByPerson(term.from, term.end) : [];
  let mine = rows;
  if (!admin && rows.length) {
    const db = await getDb();
    const showTypeIds = [...me.showTypeIds];
    const positionIds = [...me.positionIds];
    const scope = [
      showTypeIds.length ? inArray(events.showTypeId, showTypeIds) : undefined,
      positionIds.length ? inArray(shifts.positionId, positionIds) : undefined,
    ].filter((c): c is NonNullable<typeof c> => !!c);
    const crew = scope.length
      ? await db
          .selectDistinct({ personId: shifts.personId })
          .from(shifts)
          .innerJoin(events, eq(events.id, shifts.eventId))
          .where(
            and(
              gte(shifts.startsAt, `${term.from} 00:00:00`),
              lt(shifts.startsAt, `${term.end} 00:00:00`),
              or(...scope),
              await inDepartment(events.departmentId),
            ),
          )
      : [];
    const ids = new Set(crew.map((c) => c.personId));
    mine = rows.filter((r) => ids.has(r.personId));
  }
  const total = (k: "late" | "noShow" | "excused") => mine.reduce((n, r) => n + r[k], 0);
  return (
    <>
      <PageHeader title="Crew Attendance" subtitle={`${term.label} · ${admin ? "everyone" : "people on your crews"}`} />
      {admin && <StaffTabs />}
      {!features().clockIn ? (
        <Empty>Attendance needs the Clock In feature, which is off.</Empty>
      ) : (
        <section className="card">
          <p className="border-b border-slate-100 p-4 text-sm text-slate-500">
            {total("noShow")} no-shows, {total("late")} late arrivals and {total("excused")} excused this semester · late means more than{" "}
            {rules().lateAfter} minutes after the shift started. No pay is shown here.
          </p>
          {mine.length ? (
            <ul className="divide-y divide-slate-100">
              {mine.map((r) => (
                <li key={r.personId} className="p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-3">
                    <Avatar person={{ id: r.personId, firstName: r.firstName, lastName: r.lastName, photoVersion: r.photoVersion }} size={36} />
                    <span className="min-w-0 flex-1 font-medium">
                      {admin ? (
                        <Link href={`/staff/${r.personId}`} className="hover:underline">
                          {r.lastName}, {r.firstName}
                        </Link>
                      ) : (
                        `${r.lastName}, ${r.firstName}`
                      )}
                    </span>
                    <span className="flex flex-wrap gap-2 text-sm font-semibold time">
                      {r.noShow > 0 && (
                        <Tally tone="live" pill>
                          {r.noShow} no-show
                        </Tally>
                      )}
                      {r.late > 0 && (
                        <Tally tone="wait" pill>
                          {r.late} late
                        </Tally>
                      )}
                      {r.late > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-800 ring-1 ring-amber-200">{r.late} late</span>}
                      {r.excused > 0 && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700 ring-1 ring-slate-200">{r.excused} excused</span>
                      )}
                    </span>
                  </div>
                  <ul className="space-y-1 pl-12 text-sm text-slate-600">
                    {r.items.map((item, i) => (
                      <AttendanceLine key={i} item={item} />
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No late arrivals or no-shows on your crews this semester.</Empty>
          )}
        </section>
      )}
    </>
  );
}
