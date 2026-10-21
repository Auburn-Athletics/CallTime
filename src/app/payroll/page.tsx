import Link from "next/link";
import { typeLabel } from "@/lib/employee-types";
import { Empty } from "@/components/ui";
import { scheduledHours, type ScheduledRow } from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { formatDay, formatTime } from "@/lib/time";
import { PayrollHeader, payrollWindow, Tile, type WindowSearch } from "./window";
import { requirePagePower } from "@/lib/permissions";

export const metadata = { title: "Payroll · Scheduled Hours" };

const h = (n: number) => n.toFixed(2);

/**
 * Scheduled hours: every scheduled shift in the window across all show types
 * and positions, totaled by employee and by show type and position.
 */
export default async function ScheduledHoursPage({ searchParams }: { searchParams: Promise<WindowSearch> }) {
  await requirePagePower("payroll");
  const { from, to, end } = payrollWindow(await searchParams);
  const rows = await scheduledHours(from, end);
  const total = rows.reduce((n, r) => n + r.hours, 0);

  const byPerson = new Map<number, { first: ScheduledRow; shifts: number; hours: number; parts: Map<string, number> }>();
  for (const r of rows) {
    const p = byPerson.get(r.personId) ?? { first: r, shifts: 0, hours: 0, parts: new Map() };
    p.shifts += 1;
    p.hours += r.hours;
    const key = `${r.showTypeName ?? "No show type"} · ${r.positionName}`;
    p.parts.set(key, (p.parts.get(key) ?? 0) + r.hours);
    byPerson.set(r.personId, p);
  }
  const people = [...byPerson.values()].sort((a, b) =>
    `${a.first.lastName}${a.first.firstName}`.localeCompare(`${b.first.lastName}${b.first.firstName}`),
  );

  const byShow = new Map<
    string,
    {
      name: string;
      color: string | null;
      shifts: number;
      hours: number;
      positions: Map<string, { shifts: number; hours: number; people: Set<number> }>;
    }
  >();
  for (const r of rows) {
    const key = String(r.showTypeId ?? "none");
    const s = byShow.get(key) ?? { name: r.showTypeName ?? "No show type", color: r.showTypeColor, shifts: 0, hours: 0, positions: new Map() };
    s.shifts += 1;
    s.hours += r.hours;
    const pos = s.positions.get(r.positionName) ?? { shifts: 0, hours: 0, people: new Set<number>() };
    pos.shifts += 1;
    pos.hours += r.hours;
    pos.people.add(r.personId);
    s.positions.set(r.positionName, pos);
    byShow.set(key, s);
  }
  const days = [...new Set(rows.map((r) => r.startsAt.slice(0, 10)))];

  return (
    <>
      <PayrollHeader
        path="/payroll"
        from={from}
        to={to}
        actions={
          <a href={`/payroll/scheduled.csv?from=${from}&to=${to}`} className="btn-secondary">
            Download CSV
          </a>
        }
      />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Tile label="Scheduled Hours" value={h(total)} />
        <Tile label="Shifts" value={rows.length} />
        <Tile label="Employees" value={people.length} />
      </div>

      {rows.length === 0 ? (
        <Empty>No one is scheduled in these dates.</Empty>
      ) : (
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">By employee</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">Status</th>
                    <th className="px-2 py-2 font-medium">Show type · position</th>
                    <th className="px-2 py-2 text-right font-medium">Shifts</th>
                    <th className="px-4 py-2 text-right font-medium">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map(({ first: p, shifts, hours, parts }) => (
                    <tr key={p.personId} className="align-top">
                      <td className="px-4 py-2 font-medium whitespace-nowrap">
                        <Link href={`/staff/${p.personId}`} className="hover:underline">
                          {p.lastName}, {p.firstName}
                        </Link>
                      </td>
                      <td className="px-2 py-2 text-slate-600">{typeLabel(p.type, p.employeeTypeId)}</td>
                      <td className="px-2 py-2 text-xs text-slate-600">
                        {[...parts].map(([k, v]) => (
                          <span key={k} className="block">
                            {k} <span className="tabular-nums text-slate-500">{h(v)}h</span>
                          </span>
                        ))}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{shifts}</td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">{h(hours)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td className="px-4 py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{rows.length}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{h(total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">By show type and position</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Show type / position</th>
                  <th className="px-2 py-2 text-right font-medium">People</th>
                  <th className="px-2 py-2 text-right font-medium">Shifts</th>
                  <th className="px-4 py-2 text-right font-medium">Hours</th>
                </tr>
              </thead>
              {[...byShow.entries()].map(([key, s]) => (
                <tbody key={key} className="divide-y divide-slate-100 border-b border-slate-200">
                  <tr className="bg-slate-50/60 font-semibold">
                    <td className="px-4 py-2">
                      <span className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${showColor(s.color).dot}`} />
                        {s.name}
                      </span>
                    </td>
                    <td />
                    <td className="px-2 py-2 text-right tabular-nums">{s.shifts}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{h(s.hours)}</td>
                  </tr>
                  {[...s.positions].map(([name, pos]) => (
                    <tr key={name}>
                      <td className="py-1.5 pr-2 pl-9 text-slate-700">{name}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{pos.people.size}</td>
                      <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{pos.shifts}</td>
                      <td className="px-4 py-1.5 text-right tabular-nums">{h(pos.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </section>

          <details className="card overflow-hidden">
            <summary className="cursor-pointer px-4 py-3 font-semibold">Every shift ({rows.length})</summary>
            <div className="overflow-x-auto border-t border-slate-100">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">Game</th>
                    <th className="px-2 py-2 font-medium">Show type</th>
                    <th className="px-2 py-2 font-medium">Position</th>
                    <th className="px-2 py-2 font-medium">Time</th>
                    <th className="px-4 py-2 text-right font-medium">Hours</th>
                  </tr>
                </thead>
                {days.map((day) => (
                  <tbody key={day} className="divide-y divide-slate-100 border-b border-slate-200">
                    <tr className="bg-slate-50/60">
                      <th colSpan={6} className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">
                        {formatDay(`${day} 00:00:00`)}
                      </th>
                    </tr>
                    {rows
                      .filter((r) => r.startsAt.startsWith(day))
                      .map((r) => (
                        <tr key={r.shiftId}>
                          <td className="px-4 py-1.5 whitespace-nowrap">
                            {r.lastName}, {r.firstName}
                          </td>
                          <td className="px-2 py-1.5">
                            <Link href={`/events/${r.eventId}`} className="hover:underline">
                              {r.title}
                            </Link>
                          </td>
                          <td className="px-2 py-1.5">{r.showTypeName ?? "—"}</td>
                          <td className="px-2 py-1.5">{r.positionName}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap tabular-nums">
                            {formatTime(r.startsAt)}–{formatTime(r.endsAt)}
                          </td>
                          <td className="px-4 py-1.5 text-right tabular-nums">{h(r.hours)}</td>
                        </tr>
                      ))}
                  </tbody>
                ))}
              </table>
            </div>
          </details>
        </div>
      )}
    </>
  );
}
