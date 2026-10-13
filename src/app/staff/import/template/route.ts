import ExcelJS from "exceljs";
import { isAdmin, viewer } from "@/lib/permissions";
import { IMPORT_COLUMNS } from "@/lib/staff-import";

const EXAMPLE: Record<string, string> = {
  firstName: "Jordan",
  lastName: "Smith",
  email: "jzs0123@auburn.edu",
  phone: "334-555-0142",
  type: "Student",
  bannerId: "903123456",
  birthday: "5/17/2004",
  graduation: "Spring 2027",
  joinedOn: "8/15/2024",
  positions: "Camera; Utility",
  showTypes: "Football videoboard; Digital broadcast",
  notes: "",
};

/** A blank staff import sheet with every column Import reads and one example row, as CSV or XLSX. */
export async function GET(req: Request) {
  if (!isAdmin(await viewer())) return new Response("Only administrators can download this.", { status: 403 });
  const xlsx = new URL(req.url).searchParams.get("format") === "xlsx";
  if (xlsx) {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Staff");
    sheet.columns = IMPORT_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: Math.max(14, c.header.length + 4) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.addRow(EXAMPLE);
    return new Response(await book.xlsx.writeBuffer(), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="staff-import-template.xlsx"',
      },
    });
  }
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [IMPORT_COLUMNS.map((c) => c.header), IMPORT_COLUMNS.map((c) => EXAMPLE[c.key])];
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="staff-import-template.csv"' },
  });
}
