import { ListSort } from "@/components/list-sort";
import Link from "next/link";
import { Avatar, Empty, Tally } from "@/components/ui";
import { attendanceByPerson, type AttendanceItem } from "@/lib/data";
import { formatShortDay, formatTime } from "@/lib/time";
import { rules } from "@/lib/rules";

const KIND = {
  late: { text: "Late", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
  no_show: { text: "No-show", tone: "bg-red-50 text-red-800 ring-red-200" },
  excused: { text: "Excused", tone: "bg-slate-100 text-slate-700 ring-slate-200" },
} as const;

/** One late arrival, no-show or excused absence, for the report and the person's Staff page. */
export function AttendanceLine({ item }: { item: AttendanceItem }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
      <span>
        {formatShortDay(item.at)} · {item.title ?? "No game"}
        {item.positionName && ` · ${item.positionName}`}
        {item.note && <span className="text-slate-500"> · “{item.note}”</span>}
      </span>
      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${KIND[item.kind].tone}`}>
        {item.kind === "late" ? `${item.minutes} min late (call ${formatTime(item.at)})` : KIND[item.kind].text}
      </span>
    </li>
  );
}

/**
 * Attendance (Jake, 2026-11-13): each person's late arrivals (clock-ins more than the "late after" minutes past
 * the shift start) and the no-shows and excused absences an administrator marked, in the dates picked.
 */
export async function Attendance({ from, end }: { from: string; end: string }) {
  const rows = await attendanceByPerson(from, end);
  const total = (k: "late" | "noShow" | "excused") => rows.reduce((n, r) => n + r[k], 0);
  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
        <h2 className="font-semibold">Attendance</h2>
        {rows.length > 1 && (
          <ListSort
            target="attendance-list"
            keys={[
              { id: "noshow", label: "No-shows", attr: "sortNoshow", numeric: true, desc: true },
              { id: "late", label: "Times late", attr: "sortLate", numeric: true, desc: true },
              { id: "name", label: "Name", attr: "sortName" },
            ]}
          />
        )}
        <p className="w-full text-sm text-slate-500">
          {total("noShow")} no-shows, {total("late")} late arrivals and {total("excused")} excused · late means more than {rules().lateAfter} minutes
          after the shift started · mark no-shows on the Time Clock or the Game Day Board
        </p>
      </div>
      {rows.length ? (
        <ul id="attendance-list" className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li
              key={r.personId}
              className="p-4"
              data-sort-name={`${r.lastName} ${r.firstName}`.toLowerCase()}
              data-sort-late={r.late}
              data-sort-noshow={r.noShow}
            >
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <Avatar person={{ id: r.personId, firstName: r.firstName, lastName: r.lastName, photoVersion: r.photoVersion }} size={36} />
                <Link href={`/staff/${r.personId}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {r.lastName}, {r.firstName}
                </Link>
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
        <Empty>No late arrivals or no-shows in these dates.</Empty>
      )}
    </section>
  );
}
