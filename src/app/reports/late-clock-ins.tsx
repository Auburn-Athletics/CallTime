import { ListSort } from "@/components/list-sort";
import Link from "next/link";
import { Avatar, Empty } from "@/components/ui";
import { punchesBetween } from "@/lib/data";
import { formatShortDay, formatTime, hoursBetween } from "@/lib/time";
import { rules } from "@/lib/rules";

/** "2 to 10 minutes", or "15 or more minutes": the range set in Admin settings › Scheduling › Late Clock-Ins. */
const rangeLabel = () => {
  const { lateReportFrom: from, lateReportTo: to } = rules();
  return to === null ? `${from} or more minutes` : `${from} to ${to} minutes`;
};

/**
 * Late Clock-Ins (Jake, 2026-10-15): everyone who clocked in 2 to 10 minutes (or
 * the department's own range, 2026-10-21) after their shift's start (call time) in the dates picked, most late first,
 * with each time. Inactive people stay in.
 */
export async function LateClockIns({ from, end }: { from: string; end: string }) {
  const punches = await punchesBetween(from, end);
  const { lateReportFrom: lo, lateReportTo: hi } = rules();
  const late = punches
    .filter((p) => p.shiftStart)
    .map((p) => ({ p, minutes: Math.round(hoursBetween(p.shiftStart!, p.clockIn) * 60) }))
    .filter(({ p, minutes }) => p.clockIn > p.shiftStart! && minutes >= lo && (hi === null || minutes <= hi));
  const byPerson = new Map<number, { p: (typeof late)[number]["p"]; times: typeof late }>();
  for (const l of late) {
    const row = byPerson.get(l.p.personId) ?? { p: l.p, times: [] };
    row.times.push(l);
    byPerson.set(l.p.personId, row);
  }
  const rows = [...byPerson.values()].sort(
    (a, b) => b.times.length - a.times.length || `${a.p.lastName}${a.p.firstName}`.localeCompare(`${b.p.lastName}${b.p.firstName}`),
  );
  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
        <h2 className="font-semibold">Late Clock-Ins</h2>
        {rows.length > 1 && (
          <ListSort
            target="late-clock-list"
            keys={[
              { id: "name", label: "Name", attr: "sortName" },
              { id: "count", label: "Times late", attr: "sortCount", numeric: true, desc: true },
            ]}
          />
        )}
        <p className="w-full text-sm text-slate-500">
          {late.length} late {late.length === 1 ? "clock-in" : "clock-ins"} by {rows.length} {rows.length === 1 ? "employee" : "employees"} ·{" "}
          {rangeLabel()} after the shift started
        </p>
      </div>
      {rows.length ? (
        <ul id="late-clock-list" className="divide-y divide-slate-100">
          {rows.map(({ p, times }) => (
            <li key={p.personId} className="p-4" data-sort-name={`${p.lastName} ${p.firstName}`.toLowerCase()} data-sort-count={times.length}>
              <div className="mb-2 flex items-center gap-3">
                <Avatar person={{ id: p.personId, firstName: p.firstName, lastName: p.lastName, photoVersion: p.photoVersion }} size={36} />
                <Link href={`/staff/${p.personId}`} className="min-w-0 flex-1 font-medium hover:underline">
                  {p.lastName}, {p.firstName}
                </Link>
                <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-semibold text-amber-800 tabular-nums ring-1 ring-amber-200">
                  {times.length} late
                </span>
              </div>
              <ul className="space-y-1 pl-12 text-sm text-slate-600">
                {[...times].reverse().map(({ p: t, minutes }) => (
                  <li key={t.id} className="flex flex-wrap justify-between gap-x-3">
                    <span>
                      {formatShortDay(t.clockIn)} · {t.title ?? "No game"}
                      {t.positionName && ` · ${t.positionName}`}
                    </span>
                    <span className="tabular-nums">
                      Shift {formatTime(t.shiftStart!)}, clocked in {formatTime(t.clockIn)}{" "}
                      <span className="font-medium text-amber-800">({minutes} min late)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>No one clocked in {rangeLabel()} late in these dates.</Empty>
      )}
    </section>
  );
}
