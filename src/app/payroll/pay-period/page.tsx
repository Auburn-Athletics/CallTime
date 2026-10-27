import Link from "next/link";
import { typeLabel } from "@/lib/employee-types";
import { Fragment } from "react";
import { Empty } from "@/components/ui";
import { money } from "@/lib/money";
import { requirePagePower } from "@/lib/permissions";
import { payPeriodStart } from "@/lib/settings";
import { formatDay, today } from "@/lib/time";
import { rules } from "@/lib/rules";
import { PayrollHeader, Tile, windowLabel } from "../window";
import { PayPeriodStartForm } from "./start-form";
import { DEFAULT_PERIOD_START, kronosId, otherLabel, periodAfter, periodBefore, periodStartFor, periodTotals, pickPeriod } from "./totals";
import { features } from "@/lib/features";

export const metadata = { title: "Payroll · Pay Period" };

const n2 = (n: number) => n.toFixed(2);

/**
 * Payroll › Pay Period (Jake, 2026-10-15): linear games, football games and
 * confirmed time sheets added together and ÷ the unit's dollars, one pay period at a time
 * (every 2 weeks unless the department picks another length, Jake 2026-10-21).
 */
export default async function PayPeriodPage({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  await requirePagePower("payroll");
  const anchor = await payPeriodStart(DEFAULT_PERIOD_START);
  const { from, to, end } = pickPeriod((await searchParams).start, anchor);
  const { lines, rows, totals, ownTypes } = await periodTotals(from, end);
  const current = periodStartFor(today(), anchor);
  const qs = `start=${from}`;
  const other = otherLabel();
  const sourceLabel = (l: (typeof lines)[number]) =>
    l.source === "own" ? l.showTypeName : { linear: "Linear", football: "Football", timesheet: other.one }[l.source];
  // Units, then each show type with its own units (Auburn's WEP-AV), with the rounded-up Adjusted Unit beside each.
  const ownCell = (o: { hours: number; pay: number; units: number }) => (
    <>
      {n2(o.units)}
      <span className="block text-xs font-normal text-slate-500">{o.pay ? `${money(o.pay)} · ${n2(o.hours)} hrs` : ""}</span>
    </>
  );

  return (
    <>
      <PayrollHeader path="/payroll/pay-period" />

      <div className="card mb-6 space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/payroll/pay-period?start=${periodBefore(from, anchor)}`} className="btn-secondary" aria-label="Previous pay period">
            ‹
          </Link>
          <p className="min-w-0 text-center font-semibold sm:min-w-56">{windowLabel(from, to)}</p>
          <Link href={`/payroll/pay-period?start=${periodAfter(from)}`} className="btn-secondary" aria-label="Next pay period">
            ›
          </Link>
          {from !== current && (
            <Link href={`/payroll/pay-period?start=${current}`} className="text-sm text-brand hover:underline">
              Current period
            </Link>
          )}
          <div className="flex w-full flex-wrap gap-2 *:w-full sm:ml-auto sm:w-auto sm:*:w-auto">
            <a href={`/payroll/pay-period/download.xlsx?${qs}`} className="btn-primary">
              Download as Excel
            </a>
            <a href={`/payroll/pay-period/download.csv?${qs}`} className="btn-secondary">
              Download CSV
            </a>
          </div>
        </div>
        <PayPeriodStartForm start={anchor} length={rules().periodLength} />
      </div>

      <p className="mb-4 text-sm text-slate-600">
        {features().clockIn
          ? "Linear and football games on the published schedule pay their per-game rate. Confirmed time sheets for everything else pay hours × the hourly rate."
          : "Every shift on the published schedule pays its flat rate."}{" "}
        Each employee&rsquo;s total ÷ ${rules().unitDollars} (set in Admin settings › Scheduling) is their units, and Adjusted Unit rounds that up to
        the next quarter (3.01 to 3.25 becomes 3.25).{" "}
        {ownTypes.length > 0 &&
          `${ownTypes.join(" and ")} ${ownTypes.length === 1 ? "has its" : "have their"} own units, kept out of the total and set in Staff › Show Types. `}
        Full-time staff aren&rsquo;t listed because they&rsquo;re paid $0.
      </p>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Linear" value={money(totals.linear)} />
        <Tile label="Football" value={money(totals.football)} />
        <Tile label={other.many} value={money(totals.timesheets)} />
        <Tile label="Total" value={money(totals.total)} />
        <Tile label={`Units (÷ $${rules().unitDollars})`} value={n2(totals.units)} />
        <Tile label="Adjusted Unit" value={n2(totals.adjustedUnits)} />
        {ownTypes.map((t) => (
          <Tile key={t} label={`${t} Unit`} value={n2(totals.own[t].units)} />
        ))}
        {ownTypes.map((t) => (
          <Tile key={t} label={`${t} Adjusted Unit`} value={n2(totals.own[t].adjustedUnits)} />
        ))}
      </div>
      {totals.unpriced > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {totals.unpriced} {totals.unpriced === 1 ? "line has" : "lines have"} no rate set, so {totals.unpriced === 1 ? "it isn't" : "they aren't"}{" "}
          counted yet. Set rates in Time Card.
        </p>
      )}

      {rows.length === 0 ? (
        <Empty>
          {features().clockIn
            ? `No linear or football games${ownTypes.length ? `, no ${ownTypes.join(" or ")} work` : ""} and no confirmed time sheets in this pay period.`
            : "No published shifts in this pay period."}
        </Empty>
      ) : (
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">By employee</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[64rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">ID</th>
                    <th className="px-2 py-2 font-medium">Pay codes</th>
                    <th className="px-2 py-2 text-right font-medium">Linear</th>
                    <th className="px-2 py-2 text-right font-medium">Football</th>
                    <th className="px-2 py-2 text-right font-medium">{other.many}</th>
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                    <th className="px-2 py-2 text-right font-medium">Units</th>
                    <th className="px-2 py-2 text-right font-medium">Adjusted Unit</th>
                    {ownTypes.map((t) => (
                      <Fragment key={t}>
                        <th className="px-2 py-2 text-right font-medium">{t} Unit</th>
                        <th className="px-2 py-2 text-right font-medium last:pr-4">{t} Adjusted Unit</th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.personId} className="align-top">
                      <td className="px-4 py-2 font-medium whitespace-nowrap">
                        <Link href={`/staff/${r.personId}`} className="hover:underline">
                          {r.lastName}, {r.firstName}
                        </Link>
                        <span className="block text-xs font-normal text-slate-500">{r.type ? typeLabel(r.type, r.employeeTypeId) : ""}</span>
                        {r.unpriced > 0 && (
                          <span className="block text-xs font-normal text-amber-700">
                            {r.unpriced} {r.unpriced === 1 ? "line has" : "lines have"} no rate
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-slate-600 tabular-nums">{kronosId(r) ?? <span className="text-amber-700">Missing</span>}</td>
                      <td className="px-2 py-2 text-xs whitespace-nowrap text-slate-600">
                        {Object.entries(r.codes).map(([code, units]) => (
                          <span key={code} className="block">
                            {code} <span className="text-slate-500 tabular-nums">{n2(units)}</span>
                          </span>
                        ))}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {money(r.linear.pay)}
                        <span className="block text-xs text-slate-500">
                          {r.linear.games ? `${r.linear.games} ${r.linear.games === 1 ? "game" : "games"}` : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {money(r.football.pay)}
                        <span className="block text-xs text-slate-500">
                          {r.football.games ? `${r.football.games} ${r.football.games === 1 ? "game" : "games"}` : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {money(r.timesheets.pay)}
                        <span className="block text-xs text-slate-500">{r.timesheets.hours ? `${n2(r.timesheets.hours)} hrs` : ""}</span>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{money(r.totalCents)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{n2(r.units)}</td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{n2(r.adjustedUnits)}</td>
                      {ownTypes.map((t) => (
                        <Fragment key={t}>
                          <td className="px-2 py-2 text-right tabular-nums">{ownCell(r.own[t])}</td>
                          <td className="px-2 py-2 text-right font-semibold tabular-nums last:pr-4">{n2(r.own[t].adjustedUnits)}</td>
                        </Fragment>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td className="px-4 py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(totals.linear)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(totals.football)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(totals.timesheets)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{money(totals.total)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{n2(totals.units)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{n2(totals.adjustedUnits)}</td>
                    {ownTypes.map((t) => (
                      <Fragment key={t}>
                        <td className="px-2 py-2 text-right tabular-nums">{ownCell(totals.own[t])}</td>
                        <td className="px-2 py-2 text-right tabular-nums last:pr-4">{n2(totals.own[t].adjustedUnits)}</td>
                      </Fragment>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Every line</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[48rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">From</th>
                    <th className="px-2 py-2 font-medium">Game · position</th>
                    <th className="px-2 py-2 font-medium">Pay code</th>
                    <th className="px-2 py-2 text-right font-medium">Hours</th>
                    <th className="px-4 py-2 text-right font-medium">Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l, i) => (
                    <tr key={i}>
                      <td className="px-4 py-2 whitespace-nowrap text-slate-600">{formatDay(`${l.day} 00:00:00`)}</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {l.lastName}, {l.firstName}
                      </td>
                      <td className="px-2 py-2 text-slate-600">{sourceLabel(l)}</td>
                      <td className="px-2 py-2 text-slate-600">{[l.title ?? l.showTypeName, l.positionName].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-2 py-2 whitespace-nowrap text-slate-600">{l.payCode}</td>
                      <td className="px-2 py-2 text-right text-slate-600 tabular-nums">{n2(l.hours)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{l.payCents == null ? "No rate" : money(l.payCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
