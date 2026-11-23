import ExcelJS from "exceljs";
import { csvText } from "@/lib/csv";
import { atLeast, viewer } from "@/lib/permissions";
import { GAME_COLUMNS } from "@/lib/game-import";
import { SCHEDULE_COLUMNS } from "@/lib/schedule-import";
import { SEASON_COLUMNS } from "@/lib/season-import";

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

// A season for a Season Template (Jake, 2026-11-20): what the athletics site lists, nothing more.
const SEASON_EXAMPLE: Record<string, string>[] = [
  { date: "2/13/2027", opponent: "Florida", time: "6:00 PM", homeAway: "Home", outlet: "SEC Network+" },
  { date: "2/14/2027", opponent: "Florida", time: "2:00 PM", homeAway: "Home", outlet: "" },
  { date: "2/20/2027", opponent: "at Georgia", time: "TBA", homeAway: "Away", outlet: "" },
];

/**
 * A blank Import Schedule sheet with every column it reads and example rows, as
 * CSV or XLSX: ?kind=schedule for one row per shift, ?kind=season for a Season Template's file, otherwise one row per game.
 */
export async function GET(req: Request) {
  if (!atLeast(await viewer(), "scheduler")) return new Response("Only schedulers can download this.", { status: 403 });
  const params = new URL(req.url).searchParams;
  const kind = params.get("kind");
  const shifts = kind === "schedule";
  const season = kind === "season";
  const columns: readonly { key: string; header: string }[] = shifts ? SCHEDULE_COLUMNS : season ? SEASON_COLUMNS.slice(0, 6) : GAME_COLUMNS;
  const examples = shifts ? SCHEDULE_EXAMPLE : season ? SEASON_EXAMPLE : GAME_EXAMPLE;
  const name = shifts ? "schedule-import-template" : season ? "season-import-template" : "games-import-template";
  if (params.get("format") === "xlsx") {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet(shifts ? "Schedule" : season ? "Season" : "Games");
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
  const lines = [columns.map((c) => c.header), ...examples.map((e) => columns.map((c) => e[c.key] ?? ""))];
  return new Response(csvText(lines), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` },
  });
}
