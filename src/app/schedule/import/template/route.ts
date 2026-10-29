import ExcelJS from "exceljs";
import { atLeast, viewer } from "@/lib/permissions";
import { GAME_COLUMNS } from "@/lib/game-import";
import { SCHEDULE_COLUMNS } from "@/lib/schedule-import";

const GAME_EXAMPLE: Record<string, string>[] = [
  {
    date: "10/17/2026",
    title: "Volleyball vs. LSU",
    showType: "Digital broadcast",
    showType2: "Videoboard",
    call: "4:30 PM",
    onAir: "6:00 PM",
    end: "9:00 PM",
    venue: "Neville Arena",
    sport: "Volleyball",
    outlet: "SEC Network+",
    notes: "",
  },
];

// Two shifts on one game: one with someone on it, one open spot.
const game = { date: "10/17/2026", title: "Volleyball vs. LSU", showType: "Digital broadcast", venue: "Neville Arena", onAir: "6:00 PM" };
const SCHEDULE_EXAMPLE: Record<string, string>[] = [
  { ...game, position: "Camera", employee: "Riley Carter", call: "4:30 PM", end: "9:00 PM", status: "" },
  { ...game, position: "Replay", employee: "", call: "5:00 PM", end: "9:00 PM", status: "" },
];

/**
 * A blank Import Schedule sheet with every column it reads and example rows, as
 * CSV or XLSX: ?kind=schedule for one row per shift, otherwise one row per game.
 */
export async function GET(req: Request) {
  if (!atLeast(await viewer(), "scheduler")) return new Response("Only schedulers can download this.", { status: 403 });
  const params = new URL(req.url).searchParams;
  const shifts = params.get("kind") === "schedule";
  const columns: readonly { key: string; header: string }[] = shifts ? SCHEDULE_COLUMNS : GAME_COLUMNS;
  const examples = shifts ? SCHEDULE_EXAMPLE : GAME_EXAMPLE;
  const name = shifts ? "schedule-import-template" : "games-import-template";
  if (params.get("format") === "xlsx") {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(shifts ? "Schedule" : "Games");
    sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: Math.max(14, c.header.length + 6) }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    examples.forEach((e) => sheet.addRow(e));
    return new Response(await book.xlsx.writeBuffer(), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
      },
    });
  }
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [columns.map((c) => c.header), ...examples.map((e) => columns.map((c) => e[c.key] ?? ""))];
  return new Response(lines.map((l) => l.map(cell).join(",")).join("\r\n") + "\r\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` },
  });
}
