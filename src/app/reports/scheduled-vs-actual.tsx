import Link from "next/link";
import { CountUpText } from "@/components/count-up";
import { clocksIn, typeLabel } from "@/lib/employee-types";
import { Avatar, Empty } from "@/components/ui";
import { listPeople, payRateLookup, punchesBetween, scheduledHours } from "@/lib/data";
import { money } from "@/lib/money";
import { payFor, paysNothing } from "@/lib/pay";
import { workedHours } from "@/lib/clock";
import { features } from "@/lib/features";
import { formatShortDay, formatTime, nowLocal } from "@/lib/time";

const hrs = (h: number) => h.toFixed(2);
const signed = (h: number) => (Math.abs(h) < 0.005 ? "0.00" : `${h > 0 ? "+" : "−"}${Math.abs(h).toFixed(2)}`);
const signedMoney = (c: number) => (c === 0 ? "$0.00" : `${c > 0 ? "+" : "−"}${money(Math.abs(c))}`);
const payTone = (c: number) => (c === 0 ? "text-slate-600" : c > 0 ? "text-amber-800" : "text-sky-800");
const tone = (h: number) => (Math.abs(h) < 0.25 ? "text-slate-600" : h > 0 ? "text-amber-800" : "text-sky-800");

/**
 * Scheduled vs. Actual (Jake, 2026-10-20): for each employee in the dates
 * picked, the hours they were scheduled (published shifts that have ended)
 * against the hours they were on the clock, with shifts they never clocked in
 * for and clock-ins with no shift. Below, each shift that ran 15 minutes or
 * more off its schedule. Pay (Jake, 2026-10-26) is each shift's rate on the
 * scheduled hours against the same rate on the hours worked; a per-game rate
 * pays once if they clocked in at all. Full-time staff are paid $0.
 */
export async function ScheduledVsActual({ from, end }: { from: string; end: string }) {
  if (!features().clockIn)
    return (
      <Empty action={{ href: "/admin?section=scheduling&group=clock#clock-in", label: "Open Admin settings" }}>
        Employees don&rsquo;t clock in (Admin settings › Scheduling › Clock-In/Clock Out), so there are no actual hours to compare.
      </Empty>
    );
  const now = nowLocal();
  const [scheduled, punches, staff, rateOf] = await Promise.all([
    scheduledHours(from, end),
    punchesBetween(from, end, { finishedOnly: true }),
    listPeople({ includeInactive: true }),
    payRateLookup(),
  ]);
  const person = new Map(staff.map((p) => [p.id, p]));
  let unpriced = 0;
  /** Cents for these hours at this person's rate for the position and show type; null when no rate is set. */
  const pay = (personId: number, positionId: number | null, showTypeName: string | null, eventId: number | null, hours: number) => {
    if (paysNothing(person.get(personId))) return 0;
    const rate = rateOf(personId, positionId, showTypeName, eventId);
    if (!rate) unpriced++;
    return rate ? payFor(rate, hours) : 0;
  };
  // Only shifts that have ended and were published: those are what someone was expected to work.
  // Full-time staff don't clock in, so they're left out of the comparison (Nov 30 list, Jake).
  const due = scheduled.filter((s) => s.published && s.endsAt <= now && clocksIn(s.type));
  const worked = punches.map((p) => ({ ...p, hours: workedHours(p, now) }));
  const byShift = new Map<number, number>();
  for (const p of worked) if (p.shiftId) byShift.set(p.shiftId, (byShift.get(p.shiftId) ?? 0) + p.hours);
  // Actual pay: a shift's clock-ins together (so a per-game rate pays once), and each clock-in with no shift on its own.
  const groups = new Map<
    string,
    { personId: number; positionId: number | null; showTypeName: string | null; eventId: number | null; hours: number }
  >();
  for (const p of worked) {
    const key = p.shiftId ? `s${p.shiftId}` : `p${p.id}`;
    const g = groups.get(key) ?? { personId: p.personId, positionId: p.positionId, showTypeName: p.showTypeName, eventId: p.eventId, hours: 0 };
    g.hours += p.hours;
    groups.set(key, g);
  }
  const actualPay = new Map<string, number>();
  for (const [key, g] of groups) actualPay.set(key, pay(g.personId, g.positionId, g.showTypeName, g.eventId, g.hours));
  const scheduledPay = new Map(due.map((s) => [s.shiftId, pay(s.personId, s.positionId, s.showTypeName, s.eventId, s.hours)]));

  type Row = {
    personId: number;
    shifts: number;
    scheduled: number;
    worked: number;
    missed: number;
    extra: number;
    extraHours: number;
    scheduledPay: number;
    actualPay: number;
  };
  const rows = new Map<number, Row>();
  const row = (personId: number) => {
    let r = rows.get(personId);
    if (!r)
      rows.set(personId, (r = { personId, shifts: 0, scheduled: 0, worked: 0, missed: 0, extra: 0, extraHours: 0, scheduledPay: 0, actualPay: 0 }));
    return r;
  };
  for (const s of due) {
    const r = row(s.personId);
    r.shifts++;
    r.scheduled += s.hours;
    r.scheduledPay += scheduledPay.get(s.shiftId) ?? 0;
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
  for (const [key, cents] of actualPay) row(groups.get(key)!.personId).actualPay += cents;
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
      scheduledPay: t.scheduledPay + r.scheduledPay,
      actualPay: t.actualPay + r.actualPay,
    }),
    { shifts: 0, scheduled: 0, worked: 0, missed: 0, extra: 0, scheduledPay: 0, actualPay: 0 },
  );
  const off = due
    .map((s) => ({ s, worked: byShift.get(s.shiftId) ?? null, payDiff: (actualPay.get(`s${s.shiftId}`) ?? 0) - (scheduledPay.get(s.shiftId) ?? 0) }))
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
        <Tile label="Scheduled pay" value={money(total.scheduledPay)} />
        <Tile label="Actual pay" value={money(total.actualPay)} />
        <Tile label="Pay difference" value={signedMoney(total.actualPay - total.scheduledPay)} />
      </div>
      {unpriced > 0 && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Some shifts have no pay rate set, so they count as $0 here. Set rates in Payroll › Time Card.
        </p>
      )}
      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Scheduled vs. Actual</h2>
          <p className="text-sm text-slate-500">
            Scheduled is published shifts that have ended. Actual is time on the clock, breaks taken out, approved or not. Plus means they worked more
            than scheduled. Pay uses each person&rsquo;s rate for the position and show type, approved time sheets or not.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[64rem] text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 text-right font-medium">Shifts</th>
                <th className="px-4 py-2 text-right font-medium">Scheduled hrs</th>
                <th className="px-4 py-2 text-right font-medium">Actual hrs</th>
                <th className="px-4 py-2 text-right font-medium">Difference</th>
                <th className="px-4 py-2 text-right font-medium">No clock-in</th>
                <th className="px-4 py-2 text-right font-medium">Clock-ins with no shift</th>
                <th className="px-4 py-2 text-right font-medium">Scheduled pay</th>
                <th className="px-4 py-2 text-right font-medium">Actual pay</th>
                <th className="px-4 py-2 text-right font-medium">Pay difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 time">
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
                    <td className="px-4 py-2 text-right">{money(r.scheduledPay)}</td>
                    <td className="px-4 py-2 text-right">{money(r.actualPay)}</td>
                    <td
                      className={`px-4 py-2 text-right font-medium ${payTone(r.actualPay - r.scheduledPay)}`}
                      data-sort-value={r.actualPay - r.scheduledPay}
                    >
                      {signedMoney(r.actualPay - r.scheduledPay)}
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
                <td className="px-4 py-2 text-right">{money(total.scheduledPay)}</td>
                <td className="px-4 py-2 text-right">{money(total.actualPay)}</td>
                <td className="px-4 py-2 text-right">{signedMoney(total.actualPay - total.scheduledPay)}</td>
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
                  <th className="px-4 py-2 text-right font-medium">Pay difference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 time">
                {off.map(({ s, worked: w, payDiff }) => (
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
                    <td className={`px-4 py-2 text-right font-medium ${payTone(payDiff)}`} data-sort-value={payDiff}>
                      {signedMoney(payDiff)}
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
      <p className="font-display text-2xl font-bold tabular-nums">
        <CountUpText text={value} />
      </p>
    </div>
  );
}
