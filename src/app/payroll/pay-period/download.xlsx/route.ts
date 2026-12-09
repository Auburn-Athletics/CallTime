import ExcelJS from "exceljs";
import { overtimeAfter } from "@/lib/pay-period";
import { viewer, can } from "@/lib/permissions";
import { rules } from "@/lib/rules";
import { periodFromUrl } from "../period-from-url";
import { codesText, otherLabel } from "../totals";

const MONEY = '"$"#,##0.00';

/** Payroll › Pay Period as Excel: totals per employee (units worked out by formula) and every line behind them. */
export async function GET(req: Request) {
  if (!can(await viewer(), "payroll")) return new Response("Only administrators can download this.", { status: 403 });
  const { from, to, rows, lines, ownTypes } = await periodFromUrl(req);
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
    { header: `Units (÷ $${rules().unitDollars})`, key: "units", width: 12, style: { numFmt: "0.00" } },
    { header: "Adjusted Unit", key: "adjusted", width: 13, style: { numFmt: "0.00" } },
    // Each show type with its own units (Auburn's WEP-AV): its pay, units and adjusted units, outside the total.
    ...ownTypes.flatMap((t, i) => [
      { header: `${t} hours`, key: `ownHours${i}`, width: 12, style: { numFmt: "0.00" } },
      { header: `${t} pay`, key: `ownPay${i}`, width: 12, style: { numFmt: MONEY } },
      { header: `${t} Unit`, key: `ownUnits${i}`, width: 12, style: { numFmt: "0.00" } },
      { header: `${t} Adjusted Unit`, key: `ownAdjusted${i}`, width: 16, style: { numFmt: "0.00" } },
    ]),
  ];
  // Pay codes go last so the formula columns keep their letters; then hours over 40 a week, for payroll to see only
  // (security review, 2026-11-18: pay isn't changed, as how overtime is paid is HR's policy).
  sheet.columns = [
    ...sheet.columns,
    { header: "Pay codes", key: "payCodes", width: 40 },
    { header: `Hours over ${overtimeAfter()}`, key: "over40", width: 13, style: { numFmt: "0.00" } },
  ];
  const col = (key: string) => sheet.getColumn(key).letter;
  // Rounds units up to the next quarter, as adjustUnits does.
  const adjusted = (cell: string) => `CEILING(ROUND(${cell}*100,0)/25,1)/4`;
  rows.forEach((r, i) => {
    const n = i + 2;
    sheet.addRow({
      lastName: r.lastName,
      firstName: r.firstName,
      employeeId: r.employeeId,
      bannerId: r.bannerId,
      payCodes: codesText(r.codes, "; "),
      over40: Math.round(r.hoursOver40 * 100) / 100,
      linearGames: r.linear.games,
      linear: r.linear.pay / 100,
      footballGames: r.football.games,
      football: r.football.pay / 100,
      hours: Math.round(r.timesheets.hours * 100) / 100,
      timesheets: r.timesheets.pay / 100,
      total: { formula: `F${n}+H${n}+J${n}`, result: r.totalCents / 100 },
      units: { formula: `ROUND(K${n}/${rules().unitDollars},2)`, result: r.units },
      adjusted: { formula: adjusted(`L${n}`), result: r.adjustedUnits },
      ...Object.fromEntries(
        ownTypes.flatMap((t, i) => {
          const o = r.own[t];
          return [
            [`ownHours${i}`, Math.round(o.hours * 100) / 100],
            [`ownPay${i}`, o.pay / 100],
            [`ownUnits${i}`, { formula: `ROUND(${col(`ownPay${i}`)}${n}/${rules().unitDollars},2)`, result: o.units }],
            [`ownAdjusted${i}`, { formula: adjusted(`${col(`ownUnits${i}`)}${n}`), result: o.adjustedUnits }],
          ];
        }),
      ),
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
      adjusted: sum("M"),
      ...Object.fromEntries(
        ownTypes.flatMap((_, i) => [`ownHours${i}`, `ownPay${i}`, `ownUnits${i}`, `ownAdjusted${i}`].map((k) => [k, sum(col(k))])),
      ),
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
    { header: "Pay code", key: "payCode", width: 18 },
    { header: "Hours", key: "hours", width: 9, style: { numFmt: "0.00" } },
    { header: "Pay", key: "pay", width: 11, style: { numFmt: MONEY } },
  ];
  for (const l of lines)
    detail.addRow({
      ...l,
      day: new Date(`${l.day}T00:00:00Z`),
      source: l.source === "linear" ? "Linear" : l.source === "football" ? "Football" : l.source === "own" ? l.showTypeName : otherLabel().one,
      hours: Math.round(l.hours * 100) / 100,
      pay: l.payCents == null ? "No rate" : l.payCents / 100,
    });
  detail.getRow(1).font = { bold: true };
  detail.views = [{ state: "frozen", ySplit: 1 }];
  detail.autoFilter = { from: "A1", to: "J1" };

  return new Response(await book.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="pay-period-${from}-to-${to}.xlsx"`,
    },
  });
}
