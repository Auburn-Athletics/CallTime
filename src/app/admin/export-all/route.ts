import ExcelJS from "exceljs";
import { eq, getTableColumns, getTableName, is, sql, type SQL } from "drizzle-orm";
import { PgTable, type AnyPgColumn } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { audit } from "@/lib/audit";
import { currentDepartmentId } from "@/lib/department";
import { isEncrypted } from "@/lib/secret-box";
import { isAdmin, viewer } from "@/lib/permissions";
import { today } from "@/lib/time";
import { neutralize } from "@/lib/csv";

/** Sign-in secrets and device addresses: never in the export. */
const LEFT_OUT_TABLES = new Set(["passwords", "passkeys", "two_step", "login_codes", "push_subscriptions", "rate_limits"]);
/** Columns that are secret links or codes. Files (photos, documents, certification cards) are left out too. */
const LEFT_OUT_COLUMNS = new Set(["schedule_token", "schedule_token_hash", "code_hash"]);
/** Settings that hold keys and passwords for other services: any name containing one of these words, or ending in "key". */
const SECRET_WORDS = ["token", "secret", "vapid", "password"];
const isSecretSetting = (key: string) => SECRET_WORDS.some((w) => key.toLowerCase().includes(w)) || key.toLowerCase().endsWith("key");

// Spreadsheet apps run cells that start with these as formulas; prefix them so they stay text.
const safe = (v: unknown) => {
  if (v == null) return "";
  if (Array.isArray(v)) return neutralize(v.join(", "));
  if (typeof v === "string") return neutralize(v);
  return v as string | number | boolean;
};

/** Settings for the whole site rather than a department's records: in the export as they are. */
const SITE_TABLES = new Set(["app_settings", "employee_types", "custom_roles", "rate_types"]);

/**
 * Only this department's rows (security review, 2026-11-18: it used to export every department).
 * A table is limited by the first of these columns it has: its own department, else the game, shift,
 * show type, person, poll, achievement, position, sport or certification it belongs to, each of which
 * has to be in the department. A table with none of them and not in SITE_TABLES is left out.
 */
function departmentFilter(name: string, cols: Record<string, AnyPgColumn>, departmentId: number): SQL | undefined | null {
  const s = schema;
  const members = sql`(select ${s.departmentMembers.personId} from ${s.departmentMembers} where ${s.departmentMembers.departmentId} = ${departmentId})`;
  const ofDept = (
    t: typeof s.events | typeof s.shifts | typeof s.showTypes | typeof s.polls | typeof s.achievements | typeof s.positions | typeof s.certifications,
  ) => sql`(select ${t.id} from ${t} where ${t.departmentId} = ${departmentId})`;
  const byName = new Map(Object.values(cols).map((c) => [c.name, c]));
  const col = (n: string) => byName.get(n);
  if (col("department_id")) return eq(col("department_id")!, departmentId);
  if (name === "departments") return eq(col("id")!, departmentId);
  if (name === "people") return sql`${col("id")} in ${members}`;
  if (SITE_TABLES.has(name)) return undefined;
  const rules: [string, SQL][] = [
    ["event_id", ofDept(s.events)],
    ["shift_id", ofDept(s.shifts)],
    ["from_shift_id", ofDept(s.shifts)],
    ["show_type_id", ofDept(s.showTypes)],
    ["person_id", members],
    ["requester_id", members],
    ["from_person_id", members],
    ["poll_id", ofDept(s.polls)],
    ["achievement_id", ofDept(s.achievements)],
    ["position_id", ofDept(s.positions)],
    ["sport_id", sql`(select ${s.showTypeSports.id} from ${s.showTypeSports} where ${s.showTypeSports.showTypeId} in ${ofDept(s.showTypes)})`],
    ["certification_id", ofDept(s.certifications)],
  ];
  for (const [n, within] of rules) if (col(n)) return sql`${col(n)} in ${within}`;
  return null;
}

/**
 * Admin settings › Your Data › Export All Data (Jake, 2026-10-21): every table of the department's
 * data as one spreadsheet, a sheet per table, so a school can take everything with it.
 */
export async function GET() {
  const me = await viewer();
  if (!isAdmin(me)) return new Response("Only administrators can download this.", { status: 403 });
  const departmentId = (await currentDepartmentId()) ?? 1;
  const db = await getDb();
  const book = new ExcelJS.Workbook();
  book.creator = "CallTime";
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));
  for (const table of tables.sort((a, b) => getTableName(a).localeCompare(getTableName(b)))) {
    const name = getTableName(table);
    if (LEFT_OUT_TABLES.has(name)) continue;
    const where = departmentFilter(name, getTableColumns(table), departmentId);
    if (where === null) continue;
    const columns = Object.entries(getTableColumns(table)).filter(([, c]) => c.getSQLType() !== "bytea" && !LEFT_OUT_COLUMNS.has(c.name));
    let rows = (await db.select().from(table).where(where)) as Record<string, unknown>[];
    if (name === "app_settings") rows = rows.filter((r) => !isSecretSetting(String(r.key)) && !isEncrypted(String(r.value)));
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
