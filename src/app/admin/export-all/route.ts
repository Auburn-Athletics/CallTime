import ExcelJS from "exceljs";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { isAdmin, viewer } from "@/lib/permissions";
import { today } from "@/lib/time";

/** Sign-in secrets and device addresses: never in the export. */
const LEFT_OUT_TABLES = new Set(["passwords", "passkeys", "login_codes", "push_subscriptions"]);
/** Columns that are secret links or codes. Files (photos, documents, certification cards) are left out too. */
const LEFT_OUT_COLUMNS = new Set(["schedule_token", "schedule_token_hash", "code_hash"]);
/** Settings that hold keys and passwords for other services. */
const SECRET_SETTING = /token|secret|vapid|password|key$/i;

// Spreadsheet apps run cells that start with these as formulas; prefix them so they stay text.
const safe = (v: unknown) => {
  if (v == null) return "";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "string") return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return v as string | number | boolean;
};

/**
 * Admin settings › Your Data › Export All Data (Jake, 2026-10-21): every table of the department's
 * data as one spreadsheet, a sheet per table, so a school can take everything with it.
 */
export async function GET() {
  const me = await viewer();
  if (!isAdmin(me)) return new Response("Only administrators can download this.", { status: 403 });
  const db = await getDb();
  const book = new ExcelJS.Workbook();
  book.creator = "CallTime";
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));
  for (const table of tables.sort((a, b) => getTableName(a).localeCompare(getTableName(b)))) {
    const name = getTableName(table);
    if (LEFT_OUT_TABLES.has(name)) continue;
    const columns = Object.entries(getTableColumns(table)).filter(([, c]) => c.getSQLType() !== "bytea" && !LEFT_OUT_COLUMNS.has(c.name));
    let rows = (await db.select().from(table)) as Record<string, unknown>[];
    if (name === "app_settings") rows = rows.filter((r) => !SECRET_SETTING.test(String(r.key)));
    const sheet = book.addWorksheet(name.slice(0, 31));
    sheet.columns = columns.map(([key, c]) => ({ header: c.name, key, width: Math.min(40, Math.max(12, c.name.length + 2)) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.addRows(rows.map((r) => Object.fromEntries(columns.map(([key]) => [key, safe(r[key])]))));
  }
  await audit("data.exported", "Downloaded Export All Data.");
  const buffer = await book.xlsx.writeBuffer();
  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="calltime-all-data-${today()}.xlsx"`,
      "Cache-Control": "private, no-store",
    },
  });
}
