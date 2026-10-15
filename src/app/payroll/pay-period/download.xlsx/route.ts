import ExcelJS from "exceljs";
import { isAdmin, viewer } from "@/lib/permissions";
import { DOLLARS_PER_UNIT } from "../../kronos/lines";
import { periodFromUrl } from "../period-from-url";
import { otherLabel } from "../totals";

const MONEY = '"$"#,##0.00';

/** Payroll › Pay Period as Excel: totals per employee (units worked out by formula) and every line behind them. */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return new Response("Only administrators can download this.", { status: 403 });
  const { from, to, rows, lines } = await periodFromUrl(req);
  const book = new ExcelJS.Workbook();

  const sheet = book.addWorksheet("Pay period");
  sheet.columns = [
    { header: "Last name", key: "lastName", width: 16 },
    { header: "First name", key: "firstName", width: 14 },
    { header: "Employee ID", key: "employeeId", width: 13 },
    { header: "Banner ID", key: "bannerId", width: 13 },
    { header: "Linear games", key: "linearGames", width: 12 },
    { header: "Linear", key: "linear", width: 11, style: { numFmt: MONEY } },
    { header: "Football games", key: "footballGames", width: 14 },
    { header: "Football", key: "football", width: 11, style: { numFmt: MONEY } },
    { header: `${otherLabel().one} hours`, key: "hours", width: 15, style: { numFmt: "0.00" } },
    { header: otherLabel().many, key: "timesheets", width: 12, style: { numFmt: MONEY } },
    { header: "Total", key: "total", width: 12, style: { numFmt: MONEY } },
    { header: `Units (÷ ${DOLLARS_PER_UNIT})`, key: "units", width: 12, style: { numFmt: "0.00" } },
  ];
  rows.forEach((r, i) => {
    const n = i + 2;
    sheet.addRow({
      lastName: r.lastName,
      firstName: r.firstName,
      employeeId: r.employeeId,
      bannerId: r.bannerId,
      linearGames: r.linear.games,
      linear: r.linear.pay / 100,
      footballGames: r.football.games,
      football: r.football.pay / 100,
      hours: Math.round(r.timesheets.hours * 100) / 100,
      timesheets: r.timesheets.pay / 100,
      total: { formula: `F${n}+H${n}+J${n}`, result: r.totalCents / 100 },
      units: { formula: `ROUND(K${n}/${DOLLARS_PER_UNIT},2)`, result: r.units },
    });
  });
  if (rows.length) {
    const last = rows.length + 1;
    const sum = (col: string) => ({ formula: `SUM(${col}2:${col}${last})` });
    const total = sheet.addRow({
      lastName: "Total",
      linearGames: sum("E"),
      linear: sum("F"),
      footballGames: sum("G"),
      football: sum("H"),
      hours: sum("I"),
      timesheets: sum("J"),
      total: sum("K"),
      units: sum("L"),
    });
    total.font = { bold: true };
  }
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const detail = book.addWorksheet("Every line");
  detail.columns = [
    { header: "Date", key: "day", width: 12, style: { numFmt: "m/d/yyyy" } },
    { header: "Last name", key: "lastName", width: 16 },
    { header: "First name", key: "firstName", width: 14 },
    { header: "From", key: "source", width: 12 },
    { header: "Game", key: "title", width: 30 },
    { header: "Show type", key: "showTypeName", width: 20 },
    { header: "Position", key: "positionName", width: 20 },
    { header: "Hours", key: "hours", width: 9, style: { numFmt: "0.00" } },
    { header: "Pay", key: "pay", width: 11, style: { numFmt: MONEY } },
  ];
  for (const l of lines)
    detail.addRow({
      ...l,
      day: new Date(`${l.day}T00:00:00Z`),
      source: l.source === "linear" ? "Linear" : l.source === "football" ? "Football" : otherLabel().one,
      hours: Math.round(l.hours * 100) / 100,
      pay: l.payCents == null ? "No rate" : l.payCents / 100,
    });
  detail.getRow(1).font = { bold: true };
  detail.views = [{ state: "frozen", ySplit: 1 }];
  detail.autoFilter = { from: "A1", to: "I1" };

  return new Response(await book.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="pay-period-${from}-to-${to}.xlsx"`,
    },
  });
}
