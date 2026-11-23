import "server-only";
import { rules } from "@/lib/rules";
import ExcelJS from "exceljs";
import type { PersonType } from "@/db/schema";

// Reading a staff list from a CSV or Excel file for Staff › Import. Headers are
// matched loosely ("First name", "first", "FirstName"...), so the file Export
// makes, Humanity's export, or a hand-made sheet all work.

export const IMPORT_COLUMNS = [
  { key: "firstName", header: "First name", aliases: ["first", "firstname", "given name"] },
  { key: "lastName", header: "Last name", aliases: ["last", "lastname", "surname", "family name"] },
  { key: "email", header: "Email", aliases: ["email address", "e-mail", "preferred email"] },
  { key: "phone", header: "Phone", aliases: ["phone number", "mobile", "cell", "cell phone"] },
  { key: "type", header: "Status", aliases: ["type", "employee type", "employment type", "employee status"] },
  { key: "bannerId", header: "Banner ID", aliases: ["banner", "bannerid", "student id"] },
  { key: "birthday", header: "Birthday", aliases: ["birth date", "date of birth", "dob", "birthdate"] },
  { key: "graduation", header: "Expected graduation", aliases: ["graduation", "graduation date", "expected graduation date", "grad date"] },
  { key: "joinedOn", header: "Join date", aliases: ["start date", "hire date", "joined", "date joined", "joined on"] },
  { key: "positions", header: "Positions", aliases: ["position", "approved positions"] },
  { key: "showTypes", header: "Show Types", aliases: ["show type", "shows"] },
  { key: "notes", header: "Notes", aliases: ["note", "comments"] },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"] | "name";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const HEADER = new Map<string, ImportKey>([
  ...IMPORT_COLUMNS.flatMap((c) => [c.header, ...c.aliases].map((h) => [squash(h), c.key] as [string, ImportKey])),
  ["name", "name"],
  ["fullname", "name"],
  ["employee", "name"],
  ["employeename", "name"],
]);

export type Cell = string | Date;
export type RawRow = { line: number; cells: Partial<Record<ImportKey, Cell>> };

/**
 * Splits CSV text into rows of cells (quotes, doubled quotes and line breaks in
 * quotes handled). Commas separate cells, unless the first line has none and
 * uses tabs or semicolons instead.
 */
function parseCsv(text: string): string[][] {
  const first = text.slice(0, text.search(/\r|\n|$/));
  const sep = first.includes(",") ? "," : first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += c;
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** What an Excel cell holds, as text or a date (formulas give their result, links their text). */
function excelValue(v: ExcelJS.CellValue): Cell {
  if (v == null) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v) return excelValue(v.result as ExcelJS.CellValue);
    // Links: their text, which can itself be formatted text.
    if ("text" in v) return excelValue(v.text as ExcelJS.CellValue);
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("error" in v) return "";
  }
  return String(v);
}

/** Every row of the first sheet that has something in it (or of a CSV), as cells. */
export async function readGrid(
  file: File,
  limits: { bytes: number; rows: number } = { bytes: MAX_IMPORT_BYTES, rows: MAX_IMPORT_ROWS },
): Promise<Cell[][] | { error: string }> {
  const name = file.name.toLowerCase();
  // Size limits (security review, 2026-11-18), so one upload can't tie up the server. Work History takes a
  // bigger file (years of everyone's shifts), set by its caller.
  const TOO_BIG = `That file is over ${limits.bytes / 1024 / 1024} MB. Split it into smaller files and import them one at a time.`;
  const TOO_MANY = `That file has more than ${limits.rows.toLocaleString("en-US")} rows. Split it into smaller files and import them one at a time.`;
  if (file.size > limits.bytes) return { error: TOO_BIG };
  let grid: Cell[][];
  if (name.endsWith(".csv")) {
    grid = parseCsv((await file.text()).replace(/^﻿/, ""));
  } else if (name.endsWith(".xlsx")) {
    const bytes = await file.arrayBuffer();
    // An .xlsx is a zip: a small file can unpack to something huge, so its unpacked size is checked first.
    const unpacked = zipUnpackedSize(new Uint8Array(bytes));
    if (unpacked == null) return { error: "That Excel file couldn't be opened. Save it as .xlsx (not .xls) and try again." };
    if (unpacked > Math.max(MAX_UNPACKED_BYTES, limits.bytes * 10)) return { error: TOO_BIG };
    const book = new ExcelJS.Workbook();
    try {
      await book.xlsx.load(bytes);
    } catch {
      return { error: "That Excel file couldn't be opened. Save it as .xlsx (not .xls) and try again." };
    }
    const sheet = book.worksheets.find((s) => s.actualRowCount > 0);
    if (!sheet) return { error: "That spreadsheet is empty." };
    if (sheet.actualRowCount > limits.rows) return { error: TOO_MANY };
    grid = [];
    sheet.eachRow({ includeEmpty: true }, (row, n) => {
      const values = row.values as ExcelJS.CellValue[];
      grid[n - 1] = values.slice(1).map(excelValue);
    });
    grid = Array.from(grid, (r) => r ?? []);
  } else return { error: "Choose a .xlsx or .csv file." };
  if (grid.filter((r) => r.some((c) => c != null && c !== "")).length > limits.rows) return { error: TOO_MANY };
  return grid;
}

/** Imports (staff, games, schedules) take files up to 2 MB with up to 5,000 rows. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;

/** The total unpacked size of a zip's files, from its central directory; null when it isn't a zip. */
export function zipUnpackedSize(b: Uint8Array): number | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  // The end-of-central-directory record is in the last 64 KB (plus its 22 bytes).
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (at + 46 > b.length || view.getUint32(at, true) !== 0x02014b50) return null;
    total += view.getUint32(at + 24, true);
    at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return total;
}

/** The rows of the first sheet (or CSV), keyed by the columns the headers name. */
export async function readStaffFile(file: File): Promise<{ rows: RawRow[]; columns: ImportKey[] } | { error: string }> {
  const grid = await readGrid(file);
  if ("error" in grid) return grid;

  // The header row is the first one that names at least two known columns.
  const headerAt = grid.findIndex((r) => r.filter((c) => typeof c === "string" && HEADER.has(squash(c))).length >= 2);
  if (headerAt === -1) return { error: "No header row found. The first row should name the columns, like First name, Last name, Email." };
  const keys = grid[headerAt].map((c) => (typeof c === "string" ? HEADER.get(squash(c)) : undefined));
  const rows: RawRow[] = [];
  for (let i = headerAt + 1; i < grid.length; i++) {
    const cells: RawRow["cells"] = {};
    grid[i].forEach((c, j) => {
      const k = keys[j];
      if (k && !(typeof c === "string" && !c.trim())) cells[k] ??= typeof c === "string" ? c.trim() : c;
    });
    if (Object.keys(cells).length) rows.push({ line: i + 1, cells });
  }
  return { rows, columns: [...new Set(keys.filter((k): k is ImportKey => !!k))] };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) - (Number(y) > 50 ? 100 : 0) : Number(y));

/** A date as YYYY-MM-DD from a spreadsheet date, 2004-05-17, 5/17/2004, 5-17-04 or May 17, 2004. */
export function parseDay(v: Cell | undefined): string | null | undefined {
  if (v == null || v === "") return undefined;
  if (v instanceof Date) return iso(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return iso(year(m[3]), +m[1], +m[2]);
  m = s.match(/^([a-z]+)\.? (\d{1,2}),? (\d{4})$/i);
  if (m && MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) return iso(+m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
  if (/^\d{5}$/.test(s)) {
    // An Excel date that arrived as a number (days since 1899-12-30).
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86_400_000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  return null;
}

/** An expected graduation as YYYY-MM: May 2027, 2027-05, 5/2027, Spring 2027 (May), Fall 2027 (December), or a full date. */
export function parseMonth(v: Cell | undefined): string | null | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v === "string") {
    const s = v.trim();
    let m = s.match(/^(\d{4})-(\d{1,2})$/);
    if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${pad(+m[2])}`;
    m = s.match(/^(\d{1,2})[/.-](\d{4}|\d{2})$/);
    if (m && +m[1] >= 1 && +m[1] <= 12) return `${year(m[2])}-${pad(+m[1])}`;
    m = s.match(/^([a-z]+)\.?,? (\d{4})$/i);
    if (m) {
      const word = m[1].toLowerCase();
      const r = rules();
      const month =
        word === "spring"
          ? r.gradSpring
          : word === "summer"
            ? r.gradSummer
            : word === "fall" || word === "autumn"
              ? r.gradFall
              : MONTHS.indexOf(word.slice(0, 3)) + 1;
      if (month >= 1) return `${m[2]}-${pad(month)}`;
    }
  }
  const day = parseDay(v);
  return day ? day.slice(0, 7) : null;
}

/**
 * An expected graduation as YYYY-MM on the term months the profile uses
 * (Spring = May, Summer = Aug, Fall = Dec unless Admin settings says otherwise). Reads Spring 2027, a year alone
 * (Spring), May-30 or Dec-26 (Excel's month-year), 5/18/2030 and the forms
 * parseMonth knows. Placeholders like "-", "N/A" or "TES" count as blank.
 */
export function parseGraduation(v: Cell | undefined): string | null | undefined {
  if (v == null) return undefined;
  if (typeof v === "string") {
    const s = v.replace(/^'+/, "").replace(/\s+/g, " ").trim();
    if (!s || /^(-+|—|–|n\/?a|none|tbd|tes|full[- ]?time|staff)$/i.test(s)) return undefined;
    if (/^\d{4}$/.test(s)) return `${s}-${pad(rules().gradSpring)}`;
    const m = s.match(/^([a-z]{3})[a-z]*[-/ ]'?(\d{2})$/i);
    if (m && MONTHS.includes(m[1].toLowerCase())) return toTerm(`${year(m[2])}-${pad(MONTHS.indexOf(m[1].toLowerCase()) + 1)}`);
    const month = parseMonth(s);
    return month ? toTerm(month) : month;
  }
  const month = parseMonth(v);
  return month ? toTerm(month) : month;
}

/** YYYY-MM onto its term: the first term month (Admin settings, May / August / December by default) on or after it. */
const toTerm = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  const r = rules();
  const months = [r.gradSpring, r.gradSummer, r.gradFall].sort((a, b) => a - b);
  const next = months.find((t) => t >= m);
  return next ? `${y}-${pad(next)}` : `${y + 1}-${pad(months[0])}`;
};

/** Student, TES, Full-time or PSC, from however the sheet spells it. */
export function parseType(v: Cell | undefined): PersonType | null | undefined {
  if (v == null || v === "") return undefined;
  const s = squash(String(v));
  if (/^(student|studentworker|stu|sw)/.test(s)) return "student";
  if (/^(tes|temp|temporary)/.test(s)) return "tes";
  if (/^(fulltime|ft|staff|fulltimestaff)/.test(s)) return "full_time";
  if (/^psc/.test(s)) return "psc";
  return null;
}

/** "Rivera, Alex" or "Alex Rivera" into first and last. */
export function splitName(v: string): { firstName: string; lastName: string } {
  const comma = v.split(",");
  if (comma.length === 2) return { firstName: comma[1].trim(), lastName: comma[0].trim() };
  const parts = v.trim().split(/\s+/);
  return { firstName: parts.slice(0, -1).join(" ") || parts[0], lastName: parts.length > 1 ? parts.at(-1)! : "" };
}

export const listCell = (v: Cell | undefined) =>
  typeof v === "string"
    ? v
        .split(/[;,\n|]/)
        .map((x) => x.trim())
        .filter(Boolean)
    : [];
export const nameKey = squash;
