// One place to build CSV downloads (security review, 2026-11-18).
//
// Every cell is quoted the RFC 4180 way (a cell holding a comma, quote or line break is
// wrapped in quotes, quotes doubled). Text that starts with = + - @ tab or carriage return
// gets a ' in front, because Excel and Sheets run such cells as formulas: a crew member
// named "=HYPERLINK(...)" must stay text on the payroll sheet. Numbers stay as they are,
// and so does text that is just a number ("-12.50"), since that can't be a formula.

export type CsvValue = string | number | boolean | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** Text that a spreadsheet would run as a formula, with a ' in front so it stays text. */
export function neutralize(s: string) {
  return FORMULA_START.test(s) && !PLAIN_NUMBER.test(s) ? `'${s}` : s;
}

/** One CSV cell, quoted if needed and safe from formula injection. */
export function csvCell(v: CsvValue) {
  let s = v == null ? "" : String(v);
  if (typeof v === "string") s = neutralize(s);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function csvRow(cells: CsvValue[]) {
  return cells.map(csvCell).join(",");
}

/** Whole CSV text: one line per row, ending with a line break. */
export function csvText(rows: CsvValue[][], newline: "\n" | "\r\n" = "\r\n") {
  return rows.map(csvRow).join(newline) + newline;
}
