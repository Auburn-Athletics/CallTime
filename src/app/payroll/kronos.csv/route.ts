import { viewer, can } from "@/lib/permissions";
import { csvResponse } from "../csv";
import { payrollWindow } from "../window";
import { kronosLines } from "../kronos/lines";

/** Approved time sheets for Kronos, one row per clock-in, in units (pay ÷ the unit's dollars). */
export async function GET(req: Request) {
  if (!can(await viewer(), "payroll")) return new Response("Only administrators can download this.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const { from, to, end } = payrollWindow({ from: q.get("from"), to: q.get("to") });
  const lines = await kronosLines(from, end);
  return csvResponse(
    [
      ["Employee ID", "Banner ID", "Last name", "First name", "Date", "Pay code", "Units", "Hours", "Rate", "Pay", "Game", "Show type", "Position"],
      ...lines.map((l) => [
        l.employeeId,
        l.bannerId,
        l.lastName,
        l.firstName,
        l.day,
        l.payCode,
        l.units?.toFixed(2),
        l.hours.toFixed(2),
        l.rateCents == null ? null : (l.rateCents / 100).toFixed(2),
        l.payCents == null ? null : (l.payCents / 100).toFixed(2),
        l.title,
        l.showTypeName,
        l.positionName,
      ]),
    ],
    `kronos-${from}-to-${to}.csv`,
  );
}
