import { features } from "@/lib/features";
import { typeLabel } from "@/lib/employee-types";
import Link from "next/link";
import { Empty } from "@/components/ui";
import { money } from "@/lib/money";
import { formatDay } from "@/lib/time";
import { requirePagePower } from "@/lib/permissions";
import { PayrollHeader, payrollWindow, Tile, type WindowSearch } from "../window";
import { kronosLines, type KronosLine } from "./lines";
import { rules } from "@/lib/rules";
import { UnitForm } from "./unit-form";

export const metadata = { title: "Payroll · Kronos" };

const n2 = (n: number) => n.toFixed(2);
const idOf = (l: Pick<KronosLine, "type" | "bannerId" | "employeeId">) =>
  (l.type === "student" ? l.bannerId : l.employeeId) ?? l.employeeId ?? l.bannerId;

/** Kronos: approved time sheets as Auburn's payroll needs them, in units (pay ÷ the unit's dollars, set here). */
export default async function KronosPage({ searchParams }: { searchParams: Promise<WindowSearch> }) {
  await requirePagePower("payroll");
  const { from, to, end } = payrollWindow(await searchParams);
  const lines = await kronosLines(from, end);
  const units = lines.reduce((n, l) => n + (l.units ?? 0), 0);
  const hours = lines.reduce((n, l) => n + l.hours, 0);
  const unpriced = lines.filter((l) => l.payCents == null).length;

  const byPerson = new Map<number, { l: KronosLine; units: number; hours: number; pay: number; codes: Map<string, number> }>();
  for (const l of lines) {
    const t = byPerson.get(l.personId) ?? { l, units: 0, hours: 0, pay: 0, codes: new Map() };
    t.units += l.units ?? 0;
    t.hours += l.hours;
    t.pay += l.payCents ?? 0;
    t.codes.set(l.payCode, (t.codes.get(l.payCode) ?? 0) + (l.units ?? 0));
    byPerson.set(l.personId, t);
  }
  const people = [...byPerson.values()].sort((a, b) => `${a.l.lastName}${a.l.firstName}`.localeCompare(`${b.l.lastName}${b.l.firstName}`));

  const clockIn = features().clockIn;
  return (
    <>
      <PayrollHeader
        path="/payroll/kronos"
        from={from}
        to={to}
        actions={
          <a href={`/payroll/kronos.csv?from=${from}&to=${to}`} className="btn-secondary">
            Download for Kronos
          </a>
        }
      />

      <p className="mb-4 text-sm text-slate-600">
        {clockIn ? "From approved time sheets." : "From the published schedule."} Every shift is units: what it pays ÷ ${rules().unitDollars}.{" "}
        {clockIn
          ? "Linear and football games pay their per-game rate, and hourly work pays hours × the hourly rate."
          : "Every shift pays its flat rate."}{" "}
        Full-time staff aren&rsquo;t listed because they&rsquo;re paid $0.
      </p>

      <UnitForm dollars={rules().unitDollars} />

      <div className="mb-6 grid grid-cols-3 gap-3">
        <Tile label="Units" value={n2(units)} />
        <Tile label={clockIn ? "Hours worked" : "Hours scheduled"} value={n2(hours)} />
        <Tile label="Employees" value={people.length} />
      </div>
      {unpriced > 0 && (
        <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {unpriced} {unpriced === 1 ? "line has" : "lines have"} no rate set, so {unpriced === 1 ? "it has" : "they have"} no units yet. Set rates in
          Time Card.
        </p>
      )}

      {lines.length === 0 ? (
        <Empty>{clockIn ? "No approved time sheets in these dates." : "No published shifts in these dates."}</Empty>
      ) : (
        <div className="space-y-6">
          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">By employee</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">ID</th>
                    <th className="px-2 py-2 font-medium">Pay codes</th>
                    <th className="px-2 py-2 text-right font-medium">Units</th>
                    <th className="px-2 py-2 text-right font-medium">Hours</th>
                    <th className="px-4 py-2 text-right font-medium">Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {people.map(({ l, units, hours, pay, codes }) => (
                    <tr key={l.personId} className="align-top">
                      <td className="px-4 py-2 font-medium whitespace-nowrap">
                        <Link href={`/staff/${l.personId}`} className="hover:underline">
                          {l.lastName}, {l.firstName}
                        </Link>
                        <span className="block text-xs font-normal text-slate-500">{l.type ? typeLabel(l.type, l.employeeTypeId) : ""}</span>
                      </td>
                      <td className="px-2 py-2 text-slate-600 tabular-nums">{idOf(l) ?? <span className="text-amber-700">Missing</span>}</td>
                      <td className="px-2 py-2 text-xs text-slate-600">
                        {[...codes].map(([code, amount]) => (
                          <span key={code} className="block">
                            {code} <span className="text-slate-500 tabular-nums">{n2(amount)}</span>
                          </span>
                        ))}
                      </td>
                      <td className="px-2 py-2 text-right font-semibold tabular-nums">{n2(units)}</td>
                      <td className="px-2 py-2 text-right text-slate-600 tabular-nums">{n2(hours)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{money(pay)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
                  <tr>
                    <td className="px-4 py-2" colSpan={3}>
                      Total
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{n2(units)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{n2(hours)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{money(people.reduce((s, p) => s + p.pay, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <section className="card overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 font-semibold">Every line</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[44rem] text-sm">
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Employee</th>
                    <th className="px-2 py-2 font-medium">Game · position</th>
                    <th className="px-2 py-2 font-medium">Pay code</th>
                    <th className="px-2 py-2 text-right font-medium">Rate</th>
                    <th className="px-2 py-2 text-right font-medium">Hours</th>
                    <th className="px-4 py-2 text-right font-medium">Units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l) => (
                    <tr key={l.punchId}>
                      <td className="px-4 py-2 whitespace-nowrap text-slate-600">{formatDay(`${l.day} 00:00:00`)}</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {l.lastName}, {l.firstName}
                      </td>
                      <td className="px-2 py-2 text-slate-600">{[l.title ?? l.showTypeName, l.positionName].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-2 py-2 text-slate-600">{l.payCode}</td>
                      <td className="px-2 py-2 text-right text-slate-600 tabular-nums">{l.rateCents == null ? "—" : money(l.rateCents)}</td>
                      <td className="px-2 py-2 text-right text-slate-600 tabular-nums">{n2(l.hours)}</td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">{l.units == null ? "—" : n2(l.units)}</td>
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
