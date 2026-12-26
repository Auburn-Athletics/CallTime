import { notFound, redirect } from "next/navigation";
import { Empty, PageHeader, SegmentTabs } from "@/components/ui";
import { earnedFor, seesEarned } from "@/lib/earned";
import { EARNED_VIEWS, type EarnedView } from "@/lib/earned-range";
import { money } from "@/lib/money";
import { currentPerson } from "@/lib/session";
import { formatNumericDate, formatShortDay, today } from "@/lib/time";

export const metadata = { title: "What I've Earned" };

const hoursText = (n: number) => `${+n.toFixed(2)} hr`;
const span = (from: string, to: string) => `${formatNumericDate(from)} – ${formatNumericDate(to)}`;

/**
 * What I've Earned (Jake, 2026-12-13): a student's own approved pay. It only ever reads the signed-in student's own
 * lines, and only for pay periods that have ended, been closed on Payroll › Pay Period, and have every time sheet
 * confirmed (src/lib/earned.ts). Nothing here is written to the activity log.
 */
export default async function EarnedPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; start?: string; month?: string; from?: string; to?: string }>;
}) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/earned");
  if (!seesEarned(me)) notFound();
  const ask = await searchParams;
  const view: EarnedView = EARNED_VIEWS.some((v) => v.id === ask.view) ? (ask.view as EarnedView) : "period";
  const earned = await earnedFor(me.id, view, ask);
  const now = today();
  const readyChoices = earned.choices.filter((c) => c.ready);

  return (
    <>
      <PageHeader title="What I've Earned" subtitle="Your approved pay, after each pay period is closed and its time sheets are confirmed." />
      <p role="note" className="mb-6 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <strong>This is not your official pay stub.</strong> It is an estimate of your gross pay (before taxes and deductions) from your approved time
        sheets and published games at your pay rates. Your paycheck and pay stub are the official record, and they can differ.
      </p>
      <SegmentTabs
        label="How to look at your pay"
        items={EARNED_VIEWS.map((v) => ({ href: `/earned?view=${v.id}`, label: v.label, on: v.id === view }))}
      />

      {/* Nothing closed yet: no empty Pay Period list to pick from (walkthrough, Dec 21); the note below says why. */}
      {!(view === "period" && readyChoices.length === 0) && (
        <form method="get" action="/earned" className="card mb-6 flex flex-wrap items-end gap-3 p-4">
          <input type="hidden" name="view" value={view} />
          {view === "period" && (
            <label className="text-sm">
              <span className="mb-1 block font-medium">Pay Period</span>
              <select name="start" className="input w-auto" defaultValue={earned.range?.from ?? ""}>
                {readyChoices.map((c) => (
                  <option key={c.from} value={c.from}>
                    {span(c.from, c.to)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {view === "month" && (
            <label className="text-sm">
              <span className="mb-1 block font-medium">Month</span>
              <input type="month" name="month" className="input w-auto" max={now.slice(0, 7)} defaultValue={ask.month ?? now.slice(0, 7)} />
            </label>
          )}
          {view === "custom" && (
            <>
              <label className="text-sm">
                <span className="mb-1 block font-medium">From</span>
                <input type="date" name="from" className="input w-auto" max={now} defaultValue={ask.from ?? ""} required />
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">To</span>
                <input type="date" name="to" className="input w-auto" max={now} defaultValue={ask.to ?? ""} required />
              </label>
            </>
          )}
          {view === "ytd" && <p className="text-sm text-slate-600">January 1 through today.</p>}
          {view !== "ytd" && <button className="btn-primary btn-sm">Show</button>}
        </form>
      )}

      {view === "custom" && !earned.range ? (
        <Empty>Pick a start and end date, up to two years apart.</Empty>
      ) : !earned.range ? (
        <Empty>
          Nothing to show yet. Your pay appears here after a pay period has ended, your administrator has closed it, and every time sheet in it is
          confirmed.
        </Empty>
      ) : (
        <>
          <section aria-labelledby="earned-total" className="card mb-6 p-4 sm:p-6">
            <p className="text-sm text-slate-500">{span(earned.range.from, earned.range.to)}</p>
            <h2 id="earned-total" className="text-3xl font-semibold tracking-tight">
              {money(earned.totalCents)}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {hoursText(earned.totalHours)} across {earned.periods.length} closed pay {earned.periods.length === 1 ? "period" : "periods"}. Gross
              pay, before taxes and deductions.
            </p>
            {earned.hiddenDays && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="note">
                Some of these dates aren&rsquo;t included yet: pay shows only for pay periods that are closed with every time sheet confirmed.
              </p>
            )}
            {earned.unpriced > 0 && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="note">
                {earned.unpriced} {earned.unpriced === 1 ? "shift has" : "shifts have"} no pay rate set and counts as $0.00. Ask your administrator.
              </p>
            )}
          </section>

          {earned.periods.length === 0 ? (
            <Empty>No closed pay periods in these dates yet.</Empty>
          ) : (
            earned.periods.map((p) => (
              <section key={p.from} className="card mb-4 overflow-hidden">
                <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
                  <h3 className="font-semibold">{span(p.from, p.to)}</h3>
                  <p className="text-sm text-slate-600">
                    {hoursText(p.hours)} · <strong>{money(p.cents)}</strong>
                  </p>
                </header>
                {p.lines.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500">No paid shifts in this pay period.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <caption className="sr-only">Shifts paid in {span(p.from, p.to)}</caption>
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th scope="col" className="px-4 py-2 font-medium">
                            Date
                          </th>
                          <th scope="col" className="px-4 py-2 font-medium">
                            Shift
                          </th>
                          <th scope="col" className="px-4 py-2 font-medium">
                            Hours
                          </th>
                          <th scope="col" className="px-4 py-2 text-right font-medium">
                            Pay
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.lines.map((l, i) => (
                          <tr key={i} className="border-t border-slate-100">
                            <td className="whitespace-nowrap px-4 py-2">{formatShortDay(`${l.day} 00:00:00`)}</td>
                            <td className="px-4 py-2">
                              {l.title ?? l.positionName ?? "Shift"}
                              {l.title && l.positionName ? <span className="text-slate-500"> · {l.positionName}</span> : null}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2">{hoursText(l.hours)}</td>
                            <td className="whitespace-nowrap px-4 py-2 text-right">{l.payCents == null ? "No rate set" : money(l.payCents)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))
          )}
          <p className="mb-8 text-xs text-slate-500">
            Not your official pay stub: your paycheck and pay stub are the official record. Questions? Ask your administrator.
          </p>
        </>
      )}
    </>
  );
}
