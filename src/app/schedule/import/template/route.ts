import ExcelJS from "exceljs";
import { atLeast, viewer } from "@/lib/permissions";
import { GAME_COLUMNS } from "@/lib/game-import";

const EXAMPLE: Record<string, string> = {
  date: "10/17/2026",
  title: "Volleyball vs. LSU",
  showType: "Digital broadcast",
  call: "4:30 PM",
  onAir: "6:00 PM",
  end: "9:00 PM",
  venue: "Neville Arena",
  sport: "Volleyball",
  outlet: "SEC Network+",
  notes: "",
};

/** A blank game import sheet with every column Import games reads and one example row, as CSV or XLSX. */
export async function GET(req: Request) {
  if (!atLeast(await viewer(), "scheduler")) return new Response("Only schedulers can download this.", { status: 403 });
  if (new URL(req.url).searchParams.get("format") === "xlsx") {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Games");
    sheet.columns = GAME_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: Math.max(14, c.header.length + 6) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.addRow(EXAMPLE);
    return new Response(await book.xlsx.writeBuffer(), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="games-import-template.xlsx"',
      },
    });
  }
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [GAME_COLUMNS.map((c) => c.header), GAME_COLUMNS.map((c) => EXAMPLE[c.key])];
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="games-import-template.csv"' },
  });
}
