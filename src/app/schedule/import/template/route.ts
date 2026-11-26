import ExcelJS from "exceljs";
import { and, desc, gte, inArray, isNotNull, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { events, showTypeSports } from "@/db/schema";
import { csvText } from "@/lib/csv";
import { listShowTypes, showFormats, showLevels } from "@/lib/data";
import { inDepartment } from "@/lib/department";
import { buildGamesTemplate, type GamesTemplateLists } from "@/lib/games-template";
import { atLeast, canManageGames, viewer } from "@/lib/permissions";
import { addDays, nowLocal } from "@/lib/time";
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

/** Sports and networks offered even before any game uses them; the department's own come first. */
const COMMON_SPORTS = ["Baseball", "Softball", "Football", "Men's Basketball", "Women's Basketball", "Volleyball", "Soccer", "Gymnastics"];
const COMMON_NETWORKS = ["SEC Network", "SEC Network+", "ESPN", "ESPN2", "ESPNU", "ESPN+"];

/**
 * The games template's dropdowns, from this department (Jake, 2026-11-26): the show types this scheduler adds games
 * for, their sports, Show Levels and Show Formats, and the venues and networks games used in the last year.
 */
async function templateLists(v: Awaited<ReturnType<typeof viewer>>): Promise<GamesTemplateLists> {
  const db = await getDb();
  const types = (await listShowTypes()).filter((t) => canManageGames(v, t.id));
  const ids = types.map((t) => t.id);
  const since = `${addDays(nowLocal().slice(0, 10), -365)} 00:00:00`;
  const [sports, levels, formats, recent] = await Promise.all([
    ids.length ? db.select({ name: showTypeSports.name }).from(showTypeSports).where(inArray(showTypeSports.showTypeId, ids)) : [],
    showLevels(),
    showFormats(),
    db
      .select({ venue: events.venue, outlet: events.outlet, sport: events.sport })
      .from(events)
      .where(and(gte(events.callTime, since), isNotNull(events.venue), ne(events.venue, ""), await inDepartment(events.departmentId)))
      .orderBy(desc(events.callTime))
      .limit(2000),
  ]);
  const count = (list: (string | null)[]) => {
    const n = new Map<string, number>();
    for (const s of list) if (s?.trim()) n.set(s.trim(), (n.get(s.trim()) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  };
  return {
    showTypes: types.map((t) => t.name),
    sports: [...sports.map((s) => s.name), ...count(recent.map((r) => r.sport)), ...COMMON_SPORTS],
    levels: Math.max(0, ...ids.map((id) => levels[id]?.levels.length ?? 0)),
    formats: ids.flatMap((id) => (formats[id] ?? []).map((f) => f.name)),
    venues: count(recent.map((r) => r.venue)).slice(0, 50),
    networks: [...count(recent.map((r) => r.outlet)).slice(0, 30), ...COMMON_NETWORKS],
  };
}

/**
 * A blank Import Schedule sheet with every column it reads and example rows, as
 * CSV or XLSX: ?kind=schedule for one row per shift, ?kind=season for a Season Template's file, otherwise one row per game.
 */
export async function GET(req: Request) {
  const v = await viewer();
  if (!atLeast(v, "scheduler")) return new Response("Only schedulers can download this.", { status: 403 });
  const params = new URL(req.url).searchParams;
  const kind = params.get("kind");
  const shifts = kind === "schedule";
  const season = kind === "season";
  const columns: readonly { key: string; header: string }[] = shifts ? SCHEDULE_COLUMNS : season ? SEASON_COLUMNS.slice(0, 6) : GAME_COLUMNS;
  const examples = shifts ? SCHEDULE_EXAMPLE : season ? SEASON_EXAMPLE : GAME_EXAMPLE;
  const name = shifts ? "schedule-import-template" : season ? "season-import-template" : "games-import-template";
  if (params.get("format") === "xlsx" && !shifts && !season) {
    // The games template has dropdowns from this department's own lists (Jake, 2026-11-26).
    const lists = await templateLists(v);
    const type = (re: RegExp) => lists.showTypes.find((t) => re.test(t)) ?? lists.showTypes[0] ?? "";
    const book = buildGamesTemplate(lists, [
      { ...GAME_EXAMPLE[0], date: "3/6/2027", showType: type(/digital/i), showType2: "", format: "Usual" },
      {
        date: "3/7/2027",
        title: "Baseball vs. Georgia",
        showType: type(/digital/i),
        sport: "Baseball",
        format: lists.formats[0] ?? "",
        call: "11:30 AM",
        onAir: "1:00 PM",
        end: "4:30 PM",
      },
      {
        date: "3/9/2027",
        title: "Softball vs. Florida",
        showType: type(/linear/i),
        sport: "Softball",
        level: "Level 2",
        call: "3:00 PM",
        onAir: "6:00 PM",
        end: "9:30 PM",
        outlet: "SEC Network",
      },
    ]);
    return new Response(await book.xlsx.writeBuffer(), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
      },
    });
  }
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
