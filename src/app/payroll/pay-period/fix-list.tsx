import Link from "next/link";
import type { PayrollCheck } from "@/lib/data/payroll-checks";
import { formatShortDay } from "@/lib/time";
import { MATCH_MINUTES } from "@/lib/data/payroll-checks";
import { ApproveMatching } from "./approve-matching";

/** How many of a check's cases show before "and N more". */
const SHOWN = 8;

/**
 * Fix Before Payroll (Jake, 2026-11-13): one list at the top of Pay Period of what would
 * make this period's hours wrong, each kind folded with a link to where it's fixed.
 * Missing Kronos IDs (students only) and lines with no rate are counted here too, from the period's totals.
 */
export const problemCount = (checks: PayrollCheck[], missingIds: number, unpriced: number) =>
  checks.reduce((n, c) => n + c.items.length, 0) + missingIds + unpriced;

export function FixBeforePayroll({
  checks,
  missingIds,
  unpriced,
  canApprove = false,
  periodLabel,
}: {
  checks: PayrollCheck[];
  missingIds: number;
  unpriced: number;
  /** May approve time sheets (Time Clock), so the ones that match the schedule can be approved right here. */
  canApprove?: boolean;
  /** "Dec 6 – Dec 19": the counts here are for this pay period only, unlike the Requests button's (walkthrough, Dec 21). */
  periodLabel?: string;
}) {
  const found = checks.filter((c) => c.items.length);
  const total = problemCount(checks, missingIds, unpriced);
  if (!total)
    return (
      <p className="mb-6 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 ring-1 ring-emerald-200">
        Ready for payroll: nothing to fix in this pay period.
      </p>
    );
  return (
    <section className="card mb-6 overflow-hidden border-l-4 border-l-amber-400" aria-labelledby="fix-before-payroll">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 id="fix-before-payroll" className="font-semibold">
          Fix Before Payroll <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-900 time">{total}</span>
        </h2>
        <p className="text-sm text-slate-500">
          Things in this pay period{periodLabel ? ` (${periodLabel})` : ""} that could make the hours sent to payroll wrong. The Requests button and
          Time Clock count waiting time sheets from every date, so their numbers can be higher.
        </p>
      </div>
      <ul className="divide-y divide-slate-100">
        {found.map((c) => (
          <li key={c.id}>
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-200 time">
                  {c.items.length}
                </span>
                <span className="flex-1 font-medium">{c.title}</span>
                <span className="text-sm text-slate-400 group-open:rotate-90" aria-hidden>
                  ›
                </span>
              </summary>
              <div className="px-4 pb-4">
                <p className="mb-2 text-sm text-slate-600">
                  {c.fix}{" "}
                  <Link href={c.href} className="font-medium text-brand hover:underline">
                    {c.linkLabel}
                  </Link>
                </p>
                {canApprove && c.matching && <ApproveMatching ids={c.matching} minutes={MATCH_MINUTES} />}
                <ul className="space-y-1 text-sm">
                  {c.items.slice(0, SHOWN).map((i, n) => (
                    <li key={n} className="flex flex-wrap gap-x-2">
                      <span className="w-14 shrink-0 text-slate-500 time">{formatShortDay(`${i.day} 00:00:00`)}</span>
                      <Link href={`/staff/${i.personId}`} className="font-medium hover:underline">
                        {i.name}
                      </Link>
                      <span className="text-slate-600">{i.detail}</span>
                    </li>
                  ))}
                  {c.items.length > SHOWN && <li className="text-slate-500">and {c.items.length - SHOWN} more</li>}
                </ul>
              </div>
            </details>
          </li>
        ))}
        {missingIds > 0 && (
          <li className="flex items-center gap-3 px-4 py-3">
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-200 time">{missingIds}</span>
            <span className="flex-1">
              <span className="font-medium">Missing Kronos ID</span>
              <span className="block text-sm text-slate-600">
                Students only. Marked &ldquo;Missing&rdquo; in the table below. Add the Banner ID on their staff page.
              </span>
            </span>
          </li>
        )}
        {unpriced > 0 && (
          <li className="flex items-center gap-3 px-4 py-3">
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-sm font-semibold text-amber-800 ring-1 ring-amber-200 time">{unpriced}</span>
            <span className="flex-1">
              <span className="font-medium">No Rate Set</span>
              <span className="block text-sm text-slate-600">These lines aren&rsquo;t counted yet. Set rates in Time Card.</span>
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}
