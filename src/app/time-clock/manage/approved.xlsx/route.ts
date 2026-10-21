import ExcelJS from "exceljs";
import { viewer, can } from "@/lib/permissions";
import { approvedRows } from "../approved-rows";

const MONEY = '"$"#,##0.00';
const DATE_TIME = "m/d/yyyy h:mm AM/PM";
// Local times as Excel dates: written as UTC so the clock time shows unchanged.
const asDate = (local: string) => new Date(`${local.replace(" ", "T")}:00Z`);

/**
 * Confirmed Time Sheets › Download as Excel (Jake, 2026-10-15): the approved
 * clock-ins with real numbers, dates and totals, plus a sheet totalled per person.
 */
export async function GET(req: Request) {
  if (!can(await viewer(), "timeClock")) return new Response("Only administrators can download this.", { status: 403 });
  const { from, to, rows } = await approvedRows(new URL(req.url).searchParams);
  const book = new ExcelJS.Workbook();

  const sheet = book.addWorksheet("Time sheets");
  sheet.columns = [
    { header: "Last name", key: "lastName", width: 16 },
    { header: "First name", key: "firstName", width: 14 },
    { header: "Clock in", key: "clockIn", width: 20, style: { numFmt: DATE_TIME } },
    { header: "Clock out", key: "clockOut", width: 20, style: { numFmt: DATE_TIME } },
    { header: "Break (min)", key: "breakMinutes", width: 11 },
    { header: "Hours", key: "hours", width: 9, style: { numFmt: "0.00" } },
    { header: "Rate", key: "rate", width: 10, style: { numFmt: MONEY } },
    { header: "Rate type", key: "rateType", width: 16 },
    { header: "Pay", key: "pay", width: 11, style: { numFmt: MONEY } },
    { header: "Show type", key: "showType", width: 20 },
    { header: "Position", key: "position", width: 20 },
    { header: "Game", key: "game", width: 30 },
    { header: "Notes", key: "notes", width: 24 },
    { header: "Approved", key: "approved", width: 20, style: { numFmt: DATE_TIME } },
  ];
  for (const r of rows)
    sheet.addRow({
      ...r,
      clockIn: asDate(r.clockIn),
      clockOut: asDate(r.clockOut),
      approved: r.approved ? asDate(r.approved) : null,
      hours: Math.round(r.hours * 100) / 100,
    });
  if (rows.length) {
    const last = rows.length + 1;
    const total = sheet.addRow({ lastName: "Total", hours: { formula: `SUM(F2:F${last})` }, pay: { formula: `SUM(I2:I${last})` } });
    total.font = { bold: true };
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: "N1" };

  const people = book.addWorksheet("By person");
  people.columns = [
    { header: "Last name", key: "lastName", width: 16 },
    { header: "First name", key: "firstName", width: 14 },
    { header: "Clock-ins", key: "count", width: 10 },
    { header: "Hours", key: "hours", width: 9, style: { numFmt: "0.00" } },
    { header: "Pay", key: "pay", width: 11, style: { numFmt: MONEY } },
  ];
  const byPerson = new Map<number, { lastName: string; firstName: string; count: number; hours: number; pay: number }>();
  for (const r of rows) {
    const t = byPerson.get(r.personId) ?? { lastName: r.lastName, firstName: r.firstName, count: 0, hours: 0, pay: 0 };
    t.count += 1;
    t.hours += r.hours;
    t.pay += r.pay ?? 0;
    byPerson.set(r.personId, t);
  }
  for (const t of [...byPerson.values()].sort((a, b) => `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`)))
    people.addRow({ ...t, hours: Math.round(t.hours * 100) / 100, pay: Math.round(t.pay * 100) / 100 });
  people.getRow(1).font = { bold: true };
  people.views = [{ state: "frozen", ySplit: 1 }];

  return new Response(await book.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="confirmed-time-sheets-${from}-to-${to}.xlsx"`,
    },
  });
}
