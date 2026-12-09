import { viewer, can } from "@/lib/permissions";
import { overtimeAfter } from "@/lib/pay-period";
import { csvResponse } from "../../csv";
import { periodFromUrl } from "../period-from-url";
import { codesText, otherLabel } from "../totals";

const dollars = (cents: number) => (cents / 100).toFixed(2);

/** Payroll › Pay Period as CSV: one row per employee, linear + football + time sheets ÷ the unit's dollars, then each own-units show type. */
export async function GET(req: Request) {
  if (!can(await viewer(), "payroll")) return new Response("Only administrators can download this.", { status: 403 });
  const { from, to, rows, totals, ownTypes } = await periodFromUrl(req);
  return csvResponse(
    [
      [
        "Employee ID",
        "Banner ID",
        "Last name",
        "First name",
        "Pay codes",
        "Linear games",
        "Linear",
        "Football games",
        "Football",
        `${otherLabel().one} hours`,
        otherLabel().many,
        "Total",
        "Units",
        "Adjusted Unit",
        ...ownTypes.flatMap((t) => [`${t} hours`, `${t} pay`, `${t} Unit`, `${t} Adjusted Unit`]),
        // For payroll to see; pay isn't changed (security review, 2026-11-18).
        `Hours over ${overtimeAfter()}`,
      ],
      ...rows.map((r) => [
        r.employeeId,
        r.bannerId,
        r.lastName,
        r.firstName,
        codesText(r.codes, "; "),
        String(r.linear.games),
        dollars(r.linear.pay),
        String(r.football.games),
        dollars(r.football.pay),
        r.timesheets.hours.toFixed(2),
        dollars(r.timesheets.pay),
        dollars(r.totalCents),
        r.units.toFixed(2),
        r.adjustedUnits.toFixed(2),
        ...ownTypes.flatMap((t) => [r.own[t].hours.toFixed(2), dollars(r.own[t].pay), r.own[t].units.toFixed(2), r.own[t].adjustedUnits.toFixed(2)]),
        r.hoursOver40.toFixed(2),
      ]),
      [
        null,
        null,
        "Total",
        null,
        null,
        null,
        dollars(totals.linear),
        null,
        dollars(totals.football),
        null,
        dollars(totals.timesheets),
        dollars(totals.total),
        totals.units.toFixed(2),
        totals.adjustedUnits.toFixed(2),
        ...ownTypes.flatMap((t) => [
          totals.own[t].hours.toFixed(2),
          dollars(totals.own[t].pay),
          totals.own[t].units.toFixed(2),
          totals.own[t].adjustedUnits.toFixed(2),
        ]),
        null,
      ],
    ],
    `pay-period-${from}-to-${to}.csv`,
  );
}
