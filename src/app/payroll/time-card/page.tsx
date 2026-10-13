import Link from "next/link";
import { positionRates } from "@/lib/data";
import { rateInput, ratesLabel } from "@/lib/money";
import { showColor } from "@/lib/show-colors";
import { PayrollHeader } from "../window";
import { PositionRateForm } from "./rate-form";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Payroll · Time card" };

/**
 * The time card: an hourly pay rate for every position. When someone is
 * approved for a position, they start at that position's rate.
 */
export default async function TimeCardPage() {
  await requirePage("admin");
  const rows = await positionRates();
  const missing = rows.filter((p) => p.hourlyRateCents == null && p.flatRateCents == null).length;

  return (
    <>
      <PayrollHeader path="/payroll/time-card" />
      <p className="mb-4 max-w-3xl text-sm text-slate-600">
        Set the hourly and flat pay for each position. Linear and football show types pay the flat rate per game; the others pay by the hour. When an
        employee is approved for a position on their staff profile, they get that position&rsquo;s rate. You can change one person&rsquo;s rate on
        their profile.
      </p>
      {missing > 0 && (
        <p className="mb-4 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {missing} {missing === 1 ? "position doesn't" : "positions don't"} have a rate yet.
        </p>
      )}

      <ul className="max-w-4xl space-y-3">
        {rows.map((p) => {
          const differ = p.staff.filter((s) => s.rateCents !== p.hourlyRateCents || s.flatCents !== p.flatRateCents).length;
          return (
            <li key={p.id} className="card grid gap-4 p-4 md:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <p className="font-medium">
                  {p.name}
                  <span className="ml-2 text-sm font-normal text-slate-500">{ratesLabel(p.hourlyRateCents, p.flatRateCents)}</span>
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {p.showTypes.length ? (
                    p.showTypes.map((t) => (
                      <span key={t.id} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                        <span className={`h-2 w-2 rounded-full ${showColor(t.color).dot}`} />
                        {t.name}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">Not in any show type</span>
                  )}
                </div>
                {p.staff.length > 0 ? (
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-xs font-medium text-brand">
                      {p.staff.length} {p.staff.length === 1 ? "person" : "people"} in this position
                    </summary>
                    <ul className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
                      {p.staff.map((s) => (
                        <li key={s.personId} className="flex justify-between gap-2 text-xs">
                          <Link href={`/staff/${s.personId}`} className="truncate hover:underline">
                            {s.lastName}, {s.firstName}
                          </Link>
                          <span
                            className={`tabular-nums ${s.rateCents !== p.hourlyRateCents || s.flatCents !== p.flatRateCents ? "font-medium text-amber-700" : "text-slate-500"}`}
                          >
                            {ratesLabel(s.rateCents, s.flatCents)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="mt-2 text-xs text-slate-400">No one is approved for this position yet.</p>
                )}
              </div>
              <div className="md:w-80">
                <PositionRateForm
                  positionId={p.id}
                  name={p.name}
                  rate={rateInput(p.hourlyRateCents)}
                  flat={rateInput(p.flatRateCents)}
                  staffCount={p.staff.length}
                  differ={differ}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
