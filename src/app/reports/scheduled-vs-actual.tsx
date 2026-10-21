import Link from "next/link";
import { typeLabel } from "@/lib/employee-types";
import { Avatar, Empty } from "@/components/ui";
import { listPeople, punchesBetween, scheduledHours } from "@/lib/data";
import { workedHours } from "@/lib/clock";
import { features } from "@/lib/features";
import { formatShortDay, formatTime, nowLocal } from "@/lib/time";

const hrs = (h: number) => h.toFixed(2);
const signed = (h: number) => (Math.abs(h) < 0.005 ? "0.00" : `${h > 0 ? "+" : "−"}${Math.abs(h).toFixed(2)}`);
const tone = (h: number) => (Math.abs(h) < 0.25 ? "text-slate-600" : h > 0 ? "text-amber-800" : "text-sky-800");

/**
 * Scheduled vs. Actual (Jake, 2026-10-20): for each employee in the dates
 * picked, the hours they were scheduled (published shifts that have ended)
 * against the hours they were on the clock, with shifts they never clocked in
 * for and clock-ins with no shift. Below, each shift that ran 15 minutes or
 * more off its schedule.
 */
export async function ScheduledVsActual({ from, end }: { from: string; end: string }) {
  if (!features().clockIn)
    return <Empty>Employees don&rsquo;t clock in (Admin settings › Scheduling), so there are no actual hours to compare.</Empty>;
  const now = nowLocal();
  const [scheduled, punches, staff] = await Promise.all([
    scheduledHours(from, end),
    punchesBetween(from, end, { finishedOnly: true }),
    listPeople({ includeInactive: true }),
  ]);
  // Only shifts that have ended and were published: those are what someone was expected to work.
  const due = scheduled.filter((s) => s.published && s.endsAt <= now);
  const worked = punches.map((p) => ({ ...p, hours: workedHours(p, now) }));
  const byShift = new Map<number, number>();
  for (const p of worked) if (p.shiftId) byShift.set(p.shiftId, (byShift.get(p.shiftId) ?? 0) + p.hours);

  type Row = { personId: number; shifts: number; scheduled: number; worked: number; missed: number; extra: number; extraHours: number };
  const rows = new Map<number, Row>();
  const row = (personId: number) => {
    let r = rows.get(personId);
    if (!r) rows.set(personId, (r = { personId, shifts: 0, scheduled: 0, worked: 0, missed: 0, extra: 0, extraHours: 0 }));
    return r;
  };
  for (const s of due) {
    const r = row(s.personId);
    r.shifts++;
    r.scheduled += s.hours;
    if (!byShift.has(s.shiftId)) r.missed++;
  }
  for (const p of worked) {
    const r = row(p.personId);
    r.worked += p.hours;
    if (!p.shiftId) {
      r.extra++;
      r.extraHours += p.hours;
    }
  }
  const person = new Map(staff.map((p) => [p.id, p]));
  const list = [...rows.values()]
    .filter((r) => person.has(r.personId))
    .sort((a, b) => Math.abs(b.worked - b.scheduled) - Math.abs(a.worked - a.scheduled));
  const total = list.reduce(
    (t, r) => ({
      shifts: t.shifts + r.shifts,
      scheduled: t.scheduled + r.scheduled,
      worked: t.worked + r.worked,
      missed: t.missed + r.missed,
      extra: t.extra + r.extra,
    }),
    { shifts: 0, scheduled: 0, worked: 0, missed: 0, extra: 0 },
  );
  const off = due
    .map((s) => ({ s, worked: byShift.get(s.shiftId) ?? null }))
    .filter(({ s, worked }) => worked == null || Math.abs(worked - s.hours) >= 0.25)
    .sort((a, b) => a.s.startsAt.localeCompare(b.s.startsAt));

  if (!list.length) return <Empty>No one was scheduled or clocked in on these dates.</Empty>;
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-4">
        <Tile label="Scheduled hours" value={hrs(total.scheduled)} />
        <Tile label="Actual hours" value={hrs(total.worked)} />
        <Tile label="Difference" value={signed(total.worked - total.scheduled)} />
        <Tile label="Shifts with no clock-in" value={String(total.missed)} />
      </div>
      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Scheduled vs. Actual</h2>
          <p className="text-sm text-slate-500">
            Scheduled is published shifts that have ended. Actual is time on the clock, breaks taken out, approved or not. Plus means they worked more
            than scheduled.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 text-right font-medium">Shifts</th>
                <th className="px-4 py-2 text-right font-medium">Scheduled hrs</th>
                <th className="px-4 py-2 text-right font-medium">Actual hrs</th>
                <th className="px-4 py-2 text-right font-medium">Difference</th>
                <th className="px-4 py-2 text-right font-medium">No clock-in</th>
                <th className="px-4 py-2 text-right font-medium">Clock-ins with no shift</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {list.map((r) => {
                const p = person.get(r.personId)!;
                const diff = r.worked - r.scheduled;
                return (
                  <tr key={r.personId}>
                    <td className="px-4 py-2">
                      <Link href={`/staff/${p.id}`} className="flex items-center gap-2.5 hover:underline">
                        <Avatar person={p} size={28} />
                        <span>
                          <span className="block font-medium">{p.name}</span>
                          <span className="block text-xs text-slate-500">{p.type ? typeLabel(p.type, p.employeeTypeId) : ""}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-right">{r.shifts}</td>
                    <td className="px-4 py-2 text-right">{hrs(r.scheduled)}</td>
                    <td className="px-4 py-2 text-right">{hrs(r.worked)}</td>
                    <td className={`px-4 py-2 text-right font-medium ${tone(diff)}`} data-sort-value={diff.toFixed(4)}>
                      {signed(diff)}
                    </td>
                    <td className={`px-4 py-2 text-right ${r.missed ? "font-medium text-red-700" : ""}`}>{r.missed || "—"}</td>
                    <td className="px-4 py-2 text-right" data-sort-value={r.extra}>
                      {r.extra ? `${r.extra} · ${hrs(r.extraHours)} hrs` : "—"}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold">
                <td className="px-4 py-2">Total</td>
                <td className="px-4 py-2 text-right">{total.shifts}</td>
                <td className="px-4 py-2 text-right">{hrs(total.scheduled)}</td>
                <td className="px-4 py-2 text-right">{hrs(total.worked)}</td>
                <td className="px-4 py-2 text-right">{signed(total.worked - total.scheduled)}</td>
                <td className="px-4 py-2 text-right">{total.missed || "—"}</td>
                <td className="px-4 py-2 text-right">{total.extra || "—"}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Shifts that ran off schedule</h2>
          <p className="text-sm text-slate-500">Shifts worked 15 minutes or more longer or shorter than scheduled, or with no clock-in.</p>
        </div>
        {off.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Employee</th>
                  <th className="px-4 py-2 font-medium">Game · Position</th>
                  <th className="px-4 py-2 font-medium">Scheduled</th>
                  <th className="px-4 py-2 text-right font-medium">Sched. hrs</th>
                  <th className="px-4 py-2 text-right font-medium">Actual hrs</th>
                  <th className="px-4 py-2 text-right font-medium">Difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {off.map(({ s, worked: w }) => (
                  <tr key={s.shiftId}>
                    <td className="px-4 py-2 whitespace-nowrap">{formatShortDay(s.startsAt)}</td>
                    <td className="px-4 py-2">
                      {s.firstName} {s.lastName}
                    </td>
                    <td className="px-4 py-2">
                      <Link href={`/events/${s.eventId}`} className="hover:underline">
                        {s.title}
                      </Link>{" "}
                      · {s.positionName}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                    </td>
                    <td className="px-4 py-2 text-right">{hrs(s.hours)}</td>
                    <td className="px-4 py-2 text-right">{w == null ? <span className="font-medium text-red-700">No clock-in</span> : hrs(w)}</td>
                    <td className={`px-4 py-2 text-right font-medium ${tone((w ?? 0) - s.hours)}`} data-sort-value={((w ?? 0) - s.hours).toFixed(4)}>
                      {signed((w ?? 0) - s.hours)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="p-4 text-sm text-slate-500">Every shift ran within 15 minutes of its schedule.</p>
        )}
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-slate-600">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}
