import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { rateTypes } from "@/db/schema";
import { features } from "@/lib/features";
import { listShowTypes } from "@/lib/data";
import { builtInRateName, guessBasis, isBuiltInRate, rateName } from "@/lib/pay";
import { requirePagePower } from "@/lib/permissions";
import { PayrollHeader } from "../window";
import { AddRateType, RateTypeRow, ShowTypeRates } from "./forms";

export const metadata = { title: "Payroll · Show Type Rates" };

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
