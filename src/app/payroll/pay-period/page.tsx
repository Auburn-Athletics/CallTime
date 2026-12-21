import Link from "next/link";
import { typeLabel } from "@/lib/employee-types";
import { Fragment } from "react";
import { Empty } from "@/components/ui";
import { money } from "@/lib/money";
import { requirePagePower } from "@/lib/permissions";
import { payPeriodStart } from "@/lib/settings";
import { formatDay, today } from "@/lib/time";
import { rules } from "@/lib/rules";
import { HelpTip } from "@/components/help-tip";
import { PayrollHeader, Tile, windowLabel } from "../window";
import { DownloadButtons } from "./download-buttons";
import { FoldOnPhone } from "./fold-on-phone";
import { can, isAdmin } from "@/lib/permissions";
import { PERIOD_LENGTHS } from "@/lib/rules";
import {
  DEFAULT_PERIOD_START,
  kronosId,
  missingKronosId,
  otherLabel,
  periodAfter,
  periodBefore,
  periodStartFor,
  periodTotals,
  pickPeriod,
} from "./totals";
import { features } from "@/lib/features";
import { payrollChecks } from "@/lib/data/payroll-checks";
import { FixBeforePayroll, problemCount } from "./fix-list";
import { PayPeriodLock } from "./lock-form";
import { lastLockChange, lockedThrough, lockUndo } from "@/lib/payroll-rules";
import { departmentForNew } from "@/lib/department";
import { hoursMinutesText } from "@/lib/duration";
import { comparePeriods } from "@/lib/pay-compare";
import { PeriodChanges } from "./period-changes";
import { ScrollCue } from "@/components/scroll-cue";

export const metadata = { title: "Payroll · Pay Period" };

const n2 = (n: number) => n.toFixed(2);

/**
 * Payroll › Pay Period (Jake, 2026-10-15): linear games, football games and
 * confirmed time sheets added together and ÷ the unit's dollars, one pay period at a time
 * (every 2 weeks unless the department picks another length, Jake 2026-10-21).
 */
export default async function PayPeriodPage({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const me = await requirePagePower("payroll");
  const anchor = await payPeriodStart(DEFAULT_PERIOD_START);
  const { from, to, end } = pickPeriod((await searchParams).start, anchor);
  const before = pickPeriod(periodBefore(from, anchor), anchor);
  const [{ lines, rows, totals, ownTypes }, checks, locked, lockChange, undoable, last] = await Promise.all([
    periodTotals(from, end),
    payrollChecks(from, end),
    departmentForNew().then(lockedThrough),
    lastLockChange(),
    departmentForNew().then(lockUndo),
    // Pay Period Compare (walkthrough, Dec 7): last period's totals, to show each person's change.
    periodTotals(before.from, before.end),
  ]);
  const changes = comparePeriods(rows, last.rows, rules().unitDollars);
  const changeOf = new Map(changes.map((c) => [c.personId, c]));
  const current = periodStartFor(today(), anchor);
  // The page opens on the last finished period: the one to send (walkthrough, 2026-11-13).
  const toSend = periodBefore(current, anchor);
  const missingIds = rows.filter(missingKronosId).length;
  const problems = problemCount(checks, missingIds, totals.unpriced);
  // The same list warns before downloading and before closing the period (Dec 21 list, Jake: warn, don't block).
  const openItems = [
    ...checks.filter((c) => c.items.length).map((c) => ({ label: c.title, count: c.items.length })),
    ...(missingIds ? [{ label: "Missing Kronos ID", count: missingIds }] : []),
    ...(totals.unpriced ? [{ label: "No Rate Set", count: totals.unpriced }] : []),
  ];
  const lengthLabel = PERIOD_LENGTHS.find((p) => p.id === rules().periodLength)!.label.toLowerCase();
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

      <div className="card mb-4 flex flex-wrap items-center gap-2 p-4">
        <Link href={`/payroll/pay-period?start=${periodBefore(from, anchor)}`} className="btn-secondary" aria-label="Previous pay period">
          ‹
        </Link>
        <p className="min-w-0 text-center font-semibold sm:min-w-56">{windowLabel(from, to)}</p>
        <Link href={`/payroll/pay-period?start=${periodAfter(from)}`} className="btn-secondary" aria-label="Next pay period">
          ›
        </Link>
        {from === toSend ? (
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200">Period to Send</span>
        ) : from === current ? (
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">Still Open</span>
        ) : null}
        {from !== toSend && (
          <Link href={`/payroll/pay-period?start=${toSend}`} className="text-sm text-brand hover:underline">
            Period to Send ›
          </Link>
        )}
        <p className="w-full text-xs text-slate-500 sm:ml-auto sm:w-auto">
          Pay periods run {lengthLabel}.{" "}
          {isAdmin(me) ? (
            <Link href="/admin?section=scheduling#pay-period" className="text-brand underline underline-offset-2">
              Change
            </Link>
          ) : (
            "An administrator changes this in Admin settings."
          )}
        </p>
      </div>

      <FixBeforePayroll
        checks={checks}
        missingIds={missingIds}
        unpriced={totals.unpriced}
        canApprove={can(me, "timeClock")}
        periodLabel={windowLabel(from, to)}
      />

      <div className="card mb-6 flex flex-wrap items-center gap-3 p-4">
        <p className="flex-1 text-sm text-slate-600">
          {problems ? "Fix the list above first. If you download now, you'll get a warning." : "Everything checks out. Download the file for Kronos."}
        </p>
        <DownloadButtons qs={qs} warnings={openItems} />
      </div>

      <PeriodChanges changes={changes} lastLabel={windowLabel(before.from, before.to)} />

      {features().clockIn && (
        <PayPeriodLock
          from={from}
          to={to}
          lockedThrough={locked}
          ended={to < today()}
          canChange={isAdmin(me)}
          lastChange={lockChange}
          canUndo={!!undoable}
          openItems={openItems}
        />
      )}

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

      {rows.length === 0 ? (
        <Empty>
          {features().clockIn
            ? `No linear or football games${ownTypes.length ? `, no ${ownTypes.join(" or ")} work` : ""} and no confirmed time sheets in this pay period.`
            : "No published shifts in this pay period."}
        </Empty>
      ) : (
        <div className="space-y-6">
          <FoldOnPhone className="card overflow-hidden" summary={`By Employee (${rows.length})`}>
            <ScrollCue>
              <table className="w-full min-w-[64rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    {/* The Employee column stays put while the numbers scroll sideways (walkthrough, Dec 7). */}
                    <th className="sticky left-0 z-10 bg-slate-50 px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">Pay codes</th>
                    <th className="px-2 py-2 text-right font-medium">Linear</th>
                    <th className="px-2 py-2 text-right font-medium">Football</th>
                    <th className="px-2 py-2 text-right font-medium">{other.many}</th>
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                      <HelpTip term="Units" />
                    </th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                      <HelpTip term="Adjusted Unit" />
                    </th>
                    <th className="px-2 py-2 text-right font-medium whitespace-nowrap">vs. Last Period</th>
                    {ownTypes.map((t) => (
                      <Fragment key={t}>
                        <th className="px-2 py-2 text-right font-medium whitespace-nowrap">
                          <HelpTip term={`${t} Unit`} />
                        </th>
                        <th className="px-2 py-2 text-right font-medium whitespace-nowrap last:pr-4">
                          <HelpTip term={`${t} Adjusted Unit`} />
                        </th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.personId} className="align-top">
                      <td className="sticky left-0 z-10 bg-white px-4 py-2 font-medium whitespace-nowrap">
                        <Link href={`/staff/${r.personId}`} className="hover:underline">
                          {r.lastName}, {r.firstName}
                        </Link>
                        <span className="block text-xs font-normal text-slate-500">{r.type ? typeLabel(r.type, r.employeeTypeId) : ""}</span>
                        {/* The ID sits under the name so the table fits without hiding its last column (walkthrough, Dec 21). */}
                        <span className="block text-xs font-normal text-slate-500 time">
                          ID {kronosId(r) ?? (missingKronosId(r) ? <span className="text-amber-700">Missing</span> : "—")}
                        </span>
                        {r.unpriced > 0 && (
                          <span className="block text-xs font-normal text-amber-700">
                            {r.unpriced} {r.unpriced === 1 ? "line has" : "lines have"} no rate
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-xs whitespace-nowrap text-slate-600">
                        {Object.entries(r.codes).map(([code, units]) => (
                          <span key={code} className="block">
                            {code} <span className="text-slate-500 time">{n2(units)}</span>
                          </span>
                        ))}
                      </td>
                      <td className="px-2 py-2 text-right time">
                        {money(r.linear.pay)}
                        <span className="block text-xs text-slate-500">
                          {r.linear.games ? `${r.linear.games} ${r.linear.games === 1 ? "game" : "games"}` : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right time">
                        {money(r.football.pay)}
                        <span className="block text-xs text-slate-500">
                          {r.football.games ? `${r.football.games} ${r.football.games === 1 ? "game" : "games"}` : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right time">
                        {money(r.timesheets.pay)}
                        <span className="block text-xs text-slate-500">
                          {/* H:MM like the Time Clock, with the decimal hours Kronos takes (walkthrough, Dec 7). */}
                          {r.timesheets.hours ? `${hoursMinutesText(Math.round(r.timesheets.hours * 60))}, ${n2(r.timesheets.hours)} h` : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right time">{money(r.totalCents)}</td>
                      <td className="px-2 py-2 text-right time">{n2(r.units)}</td>
                      <td className="px-2 py-2 text-right font-semibold time">{n2(r.adjustedUnits)}</td>
                      <td className="px-2 py-2 text-right whitespace-nowrap time">
                        <ChangeCell change={changeOf.get(r.personId)} />
                      </td>
                      {ownTypes.map((t) => (
                        <Fragment key={t}>
                          <td className="px-2 py-2 text-right time">{ownCell(r.own[t])}</td>
                          <td className="px-2 py-2 text-right font-semibold time last:pr-4">{n2(r.own[t].adjustedUnits)}</td>
                        </Fragment>
                      ))}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td className="sticky left-0 z-10 bg-slate-50 px-4 py-2">Total</td>
                    <td className="px-2 py-2" />
                    <td className="px-2 py-2 text-right time">{money(totals.linear)}</td>
                    <td className="px-2 py-2 text-right time">{money(totals.football)}</td>
                    <td className="px-2 py-2 text-right time">{money(totals.timesheets)}</td>
                    <td className="px-2 py-2 text-right time">{money(totals.total)}</td>
                    <td className="px-2 py-2 text-right time">{n2(totals.units)}</td>
                    <td className="px-2 py-2 text-right time">{n2(totals.adjustedUnits)}</td>
                    <td className="px-2 py-2 text-right whitespace-nowrap time">
                      <ChangeCell change={{ diffCents: totals.total - last.totals.total, flag: null }} />
                    </td>
                    {ownTypes.map((t) => (
                      <Fragment key={t}>
                        <td className="px-2 py-2 text-right time">{ownCell(totals.own[t])}</td>
                        <td className="px-2 py-2 text-right time last:pr-4">{n2(totals.own[t].adjustedUnits)}</td>
                      </Fragment>
                    ))}
                  </tr>
                </tfoot>
              </table>
            </ScrollCue>
          </FoldOnPhone>

          <details className="card group overflow-hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 py-3 font-semibold hover:bg-slate-50">
              Every Line ({lines.length})
              <span className="text-sm text-slate-400 group-open:rotate-90" aria-hidden>
                ›
              </span>
            </summary>
            <ScrollCue className="border-t border-slate-100">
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
                      <td className="px-2 py-2 text-right text-slate-600 time">{n2(l.hours)}</td>
                      <td className="px-4 py-2 text-right time">{l.payCents == null ? "No rate" : money(l.payCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollCue>
          </details>
        </div>
      )}
    </>
  );
}

/** "+$120.00" or "−$40.00" against last period, in amber with a word when it's a big swing. */
function ChangeCell({ change }: { change?: { diffCents: number; flag: string | null } }) {
  if (!change) return <>—</>;
  const sign = change.diffCents > 0 ? "+" : change.diffCents < 0 ? "−" : "";
  const word = { new: "New", gone: "None now", up: "Big jump", down: "Big drop" }[change.flag ?? ""];
  return (
    <>
      <span className={change.flag === "up" || change.flag === "down" ? "font-semibold text-amber-800" : "text-slate-600"}>
        {change.diffCents ? `${sign}${money(Math.abs(change.diffCents))}` : "Same"}
      </span>
      {word && <span className="block text-xs text-amber-800">{word}</span>}
    </>
  );
}
