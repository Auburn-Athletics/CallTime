import { isAdmin, viewer } from "@/lib/permissions";
import ExcelJS from "exceljs";
import { PERSON_TYPE_LABEL } from "@/lib/people";
import { graduationLabel, staffList } from "@/lib/staff-list";
import { today } from "@/lib/time";

const COLUMNS = [
  { header: "Last name", key: "lastName", width: 18 },
  { header: "First name", key: "firstName", width: 16 },
  { header: "Phone", key: "phone", width: 16 },
  { header: "Email", key: "email", width: 32 },
  { header: "Status", key: "status", width: 12 },
  { header: "Expected graduation", key: "graduation", width: 20 },
  { header: "Banner ID", key: "bannerId", width: 12 },
  { header: "Employee ID", key: "employeeId", width: 12 },
] as const;

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
// Spreadsheet apps run cells that start with these as formulas; prefix them so they stay text.
const safe = (v: string | null | undefined) => (v && /^[=+\-@\t\r]/.test(v) ? `'${v}` : (v ?? ""));

/** The staff list as filtered on the Staff tab, as CSV or XLSX. */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return new Response("Only administrators can download this.", { status: 403 });
  const q = new URL(req.url).searchParams;
  const { people, heading } = await staffList({
    q: q.get("q") ?? undefined,
    list: q.get("list") ?? undefined,
    show: q.get("show") ?? undefined,
    position: q.get("position") ?? undefined,
  });
  const rows = people.map((p) => ({
    lastName: safe(p.lastName),
    firstName: safe(p.firstName),
    phone: safe(p.phone),
    email: safe(p.email),
    status: PERSON_TYPE_LABEL[p.type],
    graduation: graduationLabel(p.graduationDate),
    bannerId: safe(p.bannerId),
    employeeId: safe(p.employeeId),
  }));
  const name = `staff-${heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${today()}`;

  if (q.get("format") === "xlsx") {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(heading.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"));
    sheet.columns = COLUMNS.map((c) => ({ ...c }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.addRows(rows);
    const buffer = await book.xlsx.writeBuffer();
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
      },
    });
  }

  const lines = [COLUMNS.map((c) => c.header), ...rows.map((r) => COLUMNS.map((c) => r[c.key]))];
  return new Response(lines.map((l) => l.map(csvCell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` },
  });
}
