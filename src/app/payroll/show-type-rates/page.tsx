import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { rateTypes } from "@/db/schema";
import { features } from "@/lib/features";
import { listShowTypes } from "@/lib/data";
import { builtInRateName, guessBasis, isBuiltInRate, rateName } from "@/lib/pay";
import { requirePagePower } from "@/lib/permissions";
import { PayrollHeader } from "../window";
import { AddRateType, RateTypeRow, ShowTypeRates } from "./forms";

export const metadata = { title: "Payroll · Pay Rates" };

/**
 * Payroll › Show Type Rates (Jake, 2026-10-21): the rate types positions are paid,
 * and which one each show type pays.
 */
export default async function ShowTypeRatesPage() {
  await requirePagePower("payroll");
  const db = await getDb();
  const [types, shows] = await Promise.all([db.select().from(rateTypes).orderBy(asc(rateTypes.sortOrder), asc(rateTypes.key)), listShowTypes()]);
  const clockIn = features().clockIn;
  const label = (key: string) => types.find((t) => t.key === key)?.name || builtInRateName(key) || rateName(key);
  return (
    <>
      <PayrollHeader path="/payroll/show-type-rates" />
      {/* Pay Rates (walkthrough, 2026-11-13): rates were set in four places, so this tab lists every one and where it's changed. */}
      <section className="card mb-6 max-w-4xl p-5">
        <h2 className="text-lg font-semibold">Every Rate, and Where It&apos;s Set</h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {[
            ["Rate types and what each show type pays", "Below on this tab", null],
            ["Each position's amount for every rate type", "Payroll › Time Card", "/payroll/time-card"],
            ["One person's own rates, or a PSC's hourly rate", "Their Staff page", "/staff"],
            ["Special events units", "Staff › Show Types", "/staff/show-types"],
            ["Dollars per Kronos unit", "Admin settings › Scheduling", "/admin?section=scheduling"],
          ].map(([what, where, href]) => (
            <li key={what} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2">
              <span>{what}</span>
              {href ? (
                <Link href={href} className="font-medium text-brand hover:underline">
                  {where} ›
                </Link>
              ) : (
                <span className="text-slate-500">{where}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="card mb-6 max-w-4xl p-5">
        <h2 className="text-lg font-semibold">Rate Types</h2>
        <p className="mb-4 text-sm text-slate-500">
          Every position has an amount for each rate type, set on the Time Card. Rename them to match your department&apos;s words, and say whether
          each is paid per hour or once per game.
          {!clockIn && " Employees don't clock in right now, so every rate is paid once per shift whatever is picked here."}
        </p>
        <ul className="divide-y divide-slate-100">
          {types.map((t) => (
            <RateTypeRow
              key={t.key}
              rateKey={t.key}
              name={label(t.key)}
              builtIn={isBuiltInRate(t.key) ? builtInRateName(t.key) : null}
              perHour={t.perHour}
              uses={shows.filter((s) => (s.rateKey ?? guessBasis(s.name)) === t.key).length}
            />
          ))}
        </ul>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <AddRateType />
        </div>
      </section>

      <section className="card mb-6 max-w-4xl p-5">
        <h2 className="text-lg font-semibold">Show Types</h2>
        <p className="mb-4 text-sm text-slate-500">
          The rate each show type pays its crew. &ldquo;By Name&rdquo; picks one from the show type&apos;s name, the way CallTime always has: linear
          names pay Linear, football names pay Football, videoboard names pay VB, and the rest pay Digital.
        </p>
        <ShowTypeRates
          types={types.map((t) => ({ key: t.key, name: label(t.key) }))}
          shows={shows.map((s) => ({ id: s.id, name: s.name, color: s.color, rateKey: s.rateKey, byName: label(guessBasis(s.name)) }))}
        />
      </section>
    </>
  );
}
