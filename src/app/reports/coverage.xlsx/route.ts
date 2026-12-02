import ExcelJS from "exceljs";
import { coverage, getEvents, listShowTypes } from "@/lib/data";
import { eventCosts } from "@/lib/data/event-costs";
import { viewer, can } from "@/lib/permissions";
import { formatTime } from "@/lib/time";

const STATUS: Record<string, string> = { confirmed: "Filled", offered: "Offered", open: "Open", declined: "Declined" };
const asDate = (at: string) => new Date(`${at.slice(0, 10)}T00:00:00Z`);

/**
 * Reports › Event Coverage as Excel (Jake, 2026-10-19): the events checked on
 * the report (?id=1&id=2…), one row each with how well it's staffed, and a
 * second sheet with every spot on them and who's in it.
 */
export async function GET(req: Request) {
  if (!can(await viewer(), "payroll")) return new Response("Only administrators can download this.", { status: 403 });
  const ids = [
    ...new Set(
      new URL(req.url).searchParams
        .getAll("id")
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ].slice(0, 1000);
  if (!ids.length) return new Response("Check at least one event to download.", { status: 400 });
  const [events, types] = await Promise.all([getEvents(ids), listShowTypes()]);
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const book = new ExcelJS.Workbook();

  const sheet = book.addWorksheet("Event coverage");
  sheet.columns = [
    { header: "Date", key: "day", width: 12, style: { numFmt: "m/d/yyyy" } },
    { header: "Event", key: "title", width: 34 },
    { header: "Show type", key: "showType", width: 20 },
    { header: "Venue", key: "venue", width: 22 },
    { header: "Call time", key: "call", width: 10 },
    { header: "On air", key: "air", width: 10 },
    { header: "End", key: "end", width: 10 },
    { header: "Spots", key: "total", width: 8 },
    { header: "Employees", key: "people", width: 11 },
    { header: "Avg. hours", key: "avgHours", width: 11, style: { numFmt: "0.00" } },
    { header: "Cost", key: "cost", width: 12, style: { numFmt: "$#,##0.00" } },
    { header: "Open positions", key: "openPositions", width: 34 },
  ];
  const costs = await eventCosts(events, (id) => (id ? (typeName.get(id) ?? null) : null));
  for (const e of events) {
    const c = coverage(e);
    const k = costs.get(e.id)!;
    const openSpots = e.shifts.filter((s) => s.status === "open" || s.status === "declined");
    const counts = new Map<string, number>();
    for (const s of openSpots) counts.set(s.positionName, (counts.get(s.positionName) ?? 0) + 1);
    sheet.addRow({
      day: asDate(e.callTime),
      title: e.title,
      showType: e.showTypeId ? (typeName.get(e.showTypeId) ?? "") : "",
      venue: e.venue ?? "",
      call: formatTime(e.callTime),
      air: formatTime(e.startsAt),
      end: formatTime(e.endsAt),
      total: c.total,
      people: k.people,
      avgHours: k.avgHours == null ? "" : Math.round(k.avgHours * 100) / 100,
      cost: k.costCents / 100,
      openPositions: [...counts].map(([p, n]) => (n > 1 ? `${p} ×${n}` : p)).join(", "),
    });
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: "L1" };

  const crew = book.addWorksheet("Crew");
  crew.columns = [
    { header: "Date", key: "day", width: 12, style: { numFmt: "m/d/yyyy" } },
    { header: "Event", key: "title", width: 34 },
    { header: "Position", key: "position", width: 22 },
    { header: "Employee", key: "person", width: 24 },
    { header: "Status", key: "status", width: 11 },
    { header: "Start", key: "start", width: 10 },
    { header: "End", key: "end", width: 10 },
  ];
  for (const e of events)
    for (const s of e.shifts)
      crew.addRow({
        day: asDate(s.startsAt),
        title: e.title,
        position: s.positionName,
        person: s.personName ?? "",
        status: STATUS[s.status] ?? s.status,
        start: formatTime(s.startsAt),
        end: formatTime(s.endsAt),
      });
  crew.getRow(1).font = { bold: true };
  crew.views = [{ state: "frozen", ySplit: 1 }];
  crew.autoFilter = { from: "A1", to: "G1" };

  return new Response(await book.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="event-coverage.xlsx"`,
    },
  });
}
