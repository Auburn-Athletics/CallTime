import { features } from "@/lib/features";
import Link from "next/link";
import { positionRates } from "@/lib/data";
import { RateChips } from "@/components/help-tip";
import { positionRatesLabel, rateKinds, rateLabel, ratesLabel, ratesOf, startingHourly } from "@/lib/pay";
import { showColor } from "@/lib/show-colors";
import { PayrollHeader } from "../window";
import { PositionRateForm } from "./rate-form";
import { isAdmin, requirePagePower } from "@/lib/permissions";

export const metadata = { title: "Payroll · Time Card" };

/**
 * The time card: an hourly pay rate for every position. When someone is
 * approved for a position, they start at that position's rate.
 */
export default async function TimeCardPage() {
  const me = await requirePagePower("payroll");
  const rows = await positionRates();
  const missing = rows.filter((p) => rateKinds().every((k) => ratesOf(p)[k] == null) && p.tesRateCents == null).length;
  type Row = (typeof rows)[number];
  type Person = Row["staff"][number];
  // A person's rates match the position's: for an hourly-only position, the student or TES rate for their type.
  const same = (s: Person, p: Row) =>
    p.hourlyOnly ? s.hourlyRateCents === startingHourly(p, s.type) : ratesLabel(ratesOf(s)) === ratesLabel(ratesOf(p));
  const personLabel = (s: Person, p: Row) =>
    p.hourlyOnly
      ? s.hourlyRateCents == null
        ? "No rate set"
        : rateLabel({ basis: "hourly", cents: s.hourlyRateCents, plain: true })
      : ratesLabel(ratesOf(s));

  return (
    <>
      <PayrollHeader path="/payroll/time-card" />
      <p className="mb-4 max-w-3xl text-sm text-slate-600">
        {features().clockIn
          ? "Set the pay for each position. Each show type pays one of these rates, picked on Pay Rates. Hourly-only positions, like Office Hours, pay one hourly rate for students and one for TES on every show type."
          : "Set the pay for each position. Employees don't clock in, so every rate is a flat amount per shift, and each show type pays the one picked on Pay Rates. Positions like Office Hours pay one flat rate for students and one for TES on every show type."}{" "}
        When an employee is approved for a position on their staff profile, they get that position&rsquo;s rate. You can change one person&rsquo;s
        rate on their profile.
      </p>
      {missing > 0 && (
        <p className="mb-4 max-w-3xl rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {missing} {missing === 1 ? "position doesn't" : "positions don't"} have a rate yet.
        </p>
      )}

      <ul className="max-w-4xl space-y-3">
        {rows.map((p) => {
          const differ = p.staff.filter((s) => !same(s, p)).length;
          return (
            <li key={p.id} className="card grid gap-4 p-4 md:grid-cols-[1fr_auto]">
              <div className="min-w-0">
                <p className="font-medium">
                  {p.name}
                  <span className="ml-2 text-sm font-normal text-slate-500">
                    <RateChips label={positionRatesLabel(p)} />
                  </span>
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
                    <span className="text-xs text-slate-500">Not in any show type</span>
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
                          <span className={`time ${!same(s, p) ? "font-medium text-amber-700" : "text-slate-500"}`}>
                            <RateChips label={personLabel(s, p)} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No one is approved for this position yet.</p>
                )}
              </div>
              <div className="md:w-80">
                <PositionRateForm
                  positionId={p.id}
                  name={p.name}
                  rates={ratesOf(p)}
                  // Giving a rate to everyone in the position is for administrators (security review, 2026-11-18).
                  staffCount={isAdmin(me) ? p.staff.length : 0}
                  differ={differ}
                  hourlyOnly={p.hourlyOnly}
                  tesCents={p.tesRateCents}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
