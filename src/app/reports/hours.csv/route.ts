import { viewer, can } from "@/lib/permissions";
import { hoursReport } from "@/lib/data";
import { addDays, hoursBetween, today } from "@/lib/time";

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

function cell(v: string | number) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per confirmed shift, for payroll. */
export async function GET(req: Request) {
  if (!can(await viewer(), "payroll")) return new Response("Only administrators can download this.", { status: 403 });
  const url = new URL(req.url);
  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const from = isDay(fromParam) ? fromParam : addDays(today(), -13);
  const to = isDay(toParam) ? toParam : today();
  const { detail } = await hoursReport(from, addDays(to, 1));

  const rows = [
    ["Name", "Type", "Event", "Position", "Start", "End", "Hours"],
    ...detail.map((d) => [
      d.name,
      d.type,
      d.title,
      d.positionName,
      d.startsAt.slice(0, 16),
      d.endsAt.slice(0, 16),
      hoursBetween(d.startsAt, d.endsAt).toFixed(2),
    ]),
  ];
  const body = rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="hours-${from}-to-${to}.csv"`,
    },
  });
}
