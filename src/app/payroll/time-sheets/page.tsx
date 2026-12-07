import Link from "next/link";
import { Empty } from "@/components/ui";
import { payRateLookup, punchesBetween, type Punch } from "@/lib/data";
import { money } from "@/lib/money";
import { payFor, rateLabel } from "@/lib/pay";
import { formatDay, formatTime } from "@/lib/time";
import { workedHours, workedMinutes } from "@/lib/clock";
import { hoursMinutesText } from "@/lib/duration";
import { PayrollHeader, payrollWindow, Tile, type WindowSearch } from "../window";
import { requirePagePower } from "@/lib/permissions";
import { features } from "@/lib/features";
import { redirect } from "next/navigation";

export const metadata = { title: "Payroll · Confirmed Time Sheets" };

// Hours read H:MM like the Time Clock and the Dashboard; the downloads keep decimals for Kronos (Dec 7 list, Jake).
const h = (minutes: number) => hoursMinutesText(minutes);

/**
 * Confirmed time sheets: clock-outs in the window that an administrator has
 * approved. Anything not yet approved stays off this page.
 */
export default async function ConfirmedTimeSheetsPage({ searchParams }: { searchParams: Promise<WindowSearch> }) {
  await requirePagePower("payroll");
  // No time sheets when employees don't clock in (Admin settings › Scheduling).
  if (!features().clockIn) redirect("/payroll/scheduled");
  const { from, to, end } = payrollWindow(await searchParams);
  const [approved, waiting, rateOf] = await Promise.all([
    punchesBetween(from, end, { finishedOnly: true, approved: true }),
    punchesBetween(from, end, { finishedOnly: true, approved: false }),
    payRateLookup(),
  ]);
  const rows = [...approved].reverse();
  const hoursOf = (p: Punch) => workedHours(p, p.clockOut!);
  const minsOf = (p: Punch) => workedMinutes(p, p.clockOut!);
  const total = rows.reduce((n, p) => n + minsOf(p), 0);
  // Pay in cents: the person's Linear or Football rate per game for those show types, else hours times their hourly rate.
  const rate = (p: Punch) => rateOf(p.personId, p.positionId, p.showTypeName, p.eventId);
  const payOf = (p: Punch) => {
    const r = rate(p);
    return r == null ? null : payFor(r, hoursOf(p));
  };
  const totalPay = rows.reduce((n, p) => n + (payOf(p) ?? 0), 0);
  const unpriced = rows.filter((p) => payOf(p) == null).length;

  const byPerson = new Map<number, { p: Punch; count: number; hours: number; pay: number }>();
  for (const p of rows) {
    const t = byPerson.get(p.personId) ?? { p, count: 0, hours: 0, pay: 0 };
    t.count += 1;
    t.hours += minsOf(p);
    t.pay += payOf(p) ?? 0;
    byPerson.set(p.personId, t);
  }
  const people = [...byPerson.values()].sort((a, b) => `${a.p.lastName}${a.p.firstName}`.localeCompare(`${b.p.lastName}${b.p.firstName}`));
  const days = [...new Set(rows.map((p) => p.clockIn.slice(0, 10)))];

  return (
    <>
      <PayrollHeader
        path="/payroll/time-sheets"
        from={from}
        to={to}
        actions={
          <>
            <a href={`/time-clock/manage/approved.xlsx?from=${from}&to=${to}`} className="btn-secondary">
              Download as Excel
            </a>
            <a href={`/time-clock/manage/approved.csv?from=${from}&to=${to}`} className="btn-secondary">
              Download CSV
            </a>
          </>
        }
      />

      {waiting.length > 0 && (
        <Link
          href={`/time-clock/manage?from=${from}&to=${to}&status=unapproved`}
          className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100"
        >
          <span>
            <span className="font-medium">
              {waiting.length} {waiting.length === 1 ? "clock-out is" : "clock-outs are"} waiting for approval
            </span>{" "}
            and won&rsquo;t show here until an administrator approves {waiting.length === 1 ? "it" : "them"}.
          </span>
          <span className="shrink-0">Review ›</span>
        </Link>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Approved hours" value={h(total)} />
        <Tile label="Pay" value={money(totalPay)} />
        <Tile label="Time sheets" value={rows.length} />
        <Tile label="Employees" value={people.length} />
      </div>
      {unpriced > 0 && (
        <p className="mb-4 text-sm text-amber-800">
          {unpriced} {unpriced === 1 ? "time sheet has" : "time sheets have"} no pay rate, so {unpriced === 1 ? "it isn't" : "they aren't"} in the pay
          total. Set rates on the{" "}
          <Link href="/payroll/time-card" className="font-medium underline">
            Time Card
          </Link>
          .
        </p>
      )}

      {rows.length === 0 ? (
        <Empty>No approved time sheets in these dates.</Empty>
      ) : (
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">By employee</h2>
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Employee</th>
                  <th className="px-2 py-2 text-right font-medium">Time sheets</th>
                  <th className="px-2 py-2 text-right font-medium">Hours</th>
                  <th className="px-4 py-2 text-right font-medium">Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {people.map(({ p, count, hours, pay }) => (
                  <tr key={p.personId}>
                    <td className="px-4 py-2 font-medium">
                      <Link href={`/staff/${p.personId}`} className="hover:underline">
                        {p.lastName}, {p.firstName}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right time">{count}</td>
                    <td className="px-2 py-2 text-right time">{h(hours)}</td>
                    <td className="px-4 py-2 text-right font-semibold time">{money(pay)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                <tr>
                  <td className="px-4 py-2">Total</td>
                  <td className="px-2 py-2 text-right time">{rows.length}</td>
                  <td className="px-2 py-2 text-right time">{h(total)}</td>
                  <td className="px-4 py-2 text-right time">{money(totalPay)}</td>
                </tr>
              </tfoot>
            </table>
          </section>

          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Approved time sheets</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[60rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">Clock in</th>
                    <th className="px-2 py-2 font-medium">Clock out</th>
                    <th className="px-2 py-2 text-right font-medium">Hours</th>
                    <th className="px-2 py-2 text-right font-medium">Rate</th>
                    <th className="px-2 py-2 text-right font-medium">Pay</th>
                    <th className="px-2 py-2 font-medium">Show type</th>
                    <th className="px-2 py-2 font-medium">Position</th>
                    <th className="px-4 py-2 font-medium">Notes</th>
                  </tr>
                </thead>
                {days.map((day) => (
                  <tbody key={day} className="divide-y divide-slate-100 border-b border-slate-200">
                    <tr className="bg-slate-50/60">
                      <th colSpan={9} className="px-4 py-1.5 text-left text-xs font-semibold text-slate-600">
                        {formatDay(`${day} 00:00:00`)}
                      </th>
                    </tr>
                    {rows
                      .filter((p) => p.clockIn.startsWith(day))
                      .map((p) => (
                        <tr key={p.id} className="align-top">
                          <td className="px-4 py-1.5 font-medium whitespace-nowrap">
                            {p.lastName}, {p.firstName}
                          </td>
                          <td className="px-2 py-1.5 whitespace-nowrap time">{formatTime(p.clockIn)}</td>
                          <td className="px-2 py-1.5 whitespace-nowrap time">
                            {formatTime(p.clockOut!)}
                            {p.clockOut!.slice(0, 10) !== day && <span className="block text-xs text-slate-500">next day</span>}
                          </td>
                          <td className="px-2 py-1.5 text-right time">{h(minsOf(p))}</td>
                          <td className="px-2 py-1.5 text-right text-slate-500 time">{rate(p) == null ? "—" : rateLabel(rate(p)!)}</td>
                          <td className="px-2 py-1.5 text-right font-medium time">{payOf(p) == null ? "—" : money(payOf(p)!)}</td>
                          <td className="px-2 py-1.5">{p.showTypeName ?? "—"}</td>
                          <td className="px-2 py-1.5">{p.positionName ?? "—"}</td>
                          <td className="max-w-56 px-4 py-1.5 text-xs whitespace-pre-line text-slate-600">{p.notes}</td>
                        </tr>
                      ))}
                  </tbody>
                ))}
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
