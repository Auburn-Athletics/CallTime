import { viewer, can } from "@/lib/permissions";
import { csvText } from "@/lib/csv";
import { approvedRows } from "../approved-rows";

/** Approved clock-ins as a spreadsheet for payroll (one row per clock-in). */
export async function GET(req: Request) {
  if (!can(await viewer(), "timeClock")) return new Response("Only administrators can download this.", { status: 403 });
  const { from, to, rows } = await approvedRows(new URL(req.url).searchParams);
  const lines = [
    [
      "Last name",
      "First name",
      "Clock in",
      "Clock out",
      "Break (min)",
      "Hours",
      "Rate",
      "Rate type",
      "Pay",
      "Show type",
      "Position",
      "Game",
      "Notes",
      "Approved",
    ],
    ...rows.map((r) => [
      r.lastName,
      r.firstName,
      r.clockIn,
      r.clockOut,
      r.breakMinutes,
      r.hours.toFixed(2),
      r.rate == null ? "" : r.rate.toFixed(2),
      r.rateType,
      r.pay == null ? "" : r.pay.toFixed(2),
      r.showType,
      r.position,
      r.game,
      r.notes,
      r.approved,
    ]),
  ];
  return new Response(csvText(lines, "\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="approved-hours-${from}-to-${to}.csv"`,
    },
  });
}
