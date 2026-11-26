import ExcelJS from "exceljs";

// The Excel template for Import Schedule's games file (Jake, 2026-11-26): "a template I can use to import the
// schedule each month from excel ... every column needed to set-up the schedule ... dropdown functions in the
// columns that can use it." One game per row on the first sheet (the only one the import reads), dropdowns fed
// by a hidden Lists sheet, then How To and Examples sheets. Pure (no database), so the app's download and a
// one-off file for a department both build the same workbook.

export type GamesTemplateLists = {
  /** Show types, exactly as named on Staff › Show Types. */
  showTypes: string[];
  /** Sports. Only show types with sports (like Videoboard) need one of theirs; others take any name. */
  sports: string[];
  /** How many Show Levels the show types with levels have (0 = none set up, so Level 1 to 3 are offered). */
  levels: number;
  /** Show Format names, like PCR-C. "Usual" (the show type's usual crew) is always offered first. */
  formats: string[];
  venues: string[];
  networks: string[];
};

type Example = Partial<Record<ColumnKey, string | Date>>;

/** The columns, in template order. Headers match the import's (src/lib/game-import.ts); it reads them in any order. */
const COLUMNS = [
  { key: "date", header: "Date", width: 12, need: "Required", help: "The game's date, like 3/6/2027." },
  { key: "title", header: "Game", width: 30, need: "Required", help: "The game's name, like Baseball vs. Georgia. Trainings can leave it blank." },
  { key: "showType", header: "Show Type", width: 22, need: "Required", help: "Pick from the list. The game gets this show type's usual crew." },
  {
    key: "sport",
    header: "Sport",
    width: 18,
    need: "Sometimes",
    help: "Required when the show type has sports (like Videoboard): picks that sport's crew. Also used for PCR-C and Matchup Preview.",
  },
  { key: "level", header: "Show Level", width: 12, need: "Optional", help: "Linear shows only. Blank = the show type's starting level (Level 3)." },
  {
    key: "format",
    header: "Show Format",
    width: 14,
    need: "Optional",
    help: "Usual (or blank) = the usual crew. PCR-C = Director, 2 Cameras, EIC and Bug Op, for digital Baseball and Softball.",
  },
  {
    key: "showType2",
    header: "Second Show Type",
    width: 20,
    need: "Optional",
    help: "A second crew on the same game, like Videoboard with a Digital broadcast.",
  },
  {
    key: "call",
    header: "Call Time",
    width: 11,
    need: "Required",
    help: "Crew call, like 4:30 PM. Call Time Rules may make some positions earlier.",
  },
  { key: "onAir", header: "On Air", width: 11, need: "Optional", help: "Game or air time, like 6:00 PM. Needed for Call Time Rules." },
  {
    key: "end",
    header: "End",
    width: 11,
    need: "Required",
    help: "When the crew is done, like 9:30 PM. Earlier than the call means after midnight.",
  },
  { key: "venue", header: "Venue", width: 22, need: "Optional", help: "Pick from the list or type a new one." },
  { key: "outlet", header: "Network", width: 16, need: "Optional", help: "Pick from the list or type a new one." },
  { key: "notes", header: "Notes", width: 36, need: "Optional", help: "Anything the crew should know. Shows on the game." },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];

/** Rows that get dropdowns and formats: enough for a busy month. */
const ROWS = 400;
const BRAND = "FF0C2340";
const TINT = "FFE8EDF5";

const letter = (key: ColumnKey) => String.fromCharCode(65 + COLUMNS.findIndex((c) => c.key === key));

/** Level 1 to Level n (3 when nothing is set up yet, as linear show types start with). */
export const levelNames = (n: number) => Array.from({ length: n || 3 }, (_, i) => `Level ${i + 1}`);

/** Each list once, case-insensitively, keeping the first spelling and order. */
const unique = (list: string[]) => {
  const seen = new Set<string>();
  return list.map((s) => s.trim()).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
};

export function buildGamesTemplate(lists: GamesTemplateLists, examples: Example[], title = "CallTime Games Import"): ExcelJS.Workbook {
  const book = new ExcelJS.Workbook();
  book.creator = "CallTime";
  book.title = title;
  const games = book.addWorksheet("Games", { views: [{ state: "frozen", ySplit: 1 }], properties: { tabColor: { argb: BRAND } } });
  const howTo = book.addWorksheet("How To");
  const sample = book.addWorksheet("Examples");
  const listSheet = book.addWorksheet("Lists", { state: "hidden" });

  // The lists the dropdowns read, one column each. Hidden, but Unhide shows them to edit for another department.
  const columns: { key: string; header: string; values: string[] }[] = [
    { key: "showTypes", header: "Show Types", values: unique(lists.showTypes) },
    { key: "sports", header: "Sports", values: unique(lists.sports) },
    { key: "levels", header: "Show Levels", values: levelNames(lists.levels) },
    { key: "formats", header: "Show Formats", values: unique(["Usual", ...lists.formats]) },
    { key: "venues", header: "Venues", values: unique(lists.venues) },
    { key: "networks", header: "Networks", values: unique(lists.networks) },
  ];
  const range = new Map<string, string>();
  columns.forEach((c, i) => {
    const col = String.fromCharCode(65 + i);
    listSheet.getColumn(i + 1).width = 26;
    listSheet.getCell(`${col}1`).value = c.header;
    listSheet.getCell(`${col}1`).font = { bold: true };
    c.values.forEach((v, j) => (listSheet.getCell(`${col}${j + 2}`).value = v));
    // A list with room to grow: rows added under it on the Lists sheet show up in the dropdown.
    range.set(c.key, `Lists!$${col}$2:$${col}$${Math.max(c.values.length + 1, 60)}`);
  });

  const styleHeader = (sheet: ExcelJS.Worksheet) => {
    const row = sheet.getRow(1);
    row.height = 22;
    row.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
      cell.alignment = { vertical: "middle" };
    });
  };
  for (const sheet of [games, sample]) {
    sheet.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    styleHeader(sheet);
    sheet.getColumn("date").numFmt = "m/d/yyyy";
    for (const k of ["call", "onAir", "end"] as const) sheet.getColumn(k).numFmt = "h:mm AM/PM";
  }
  games.autoFilter = { from: "A1", to: `${letter("notes")}1` };

  // Dropdowns. Strict where the import only takes a listed value; a warning (that still allows it) where a new one is fine.
  const add = (key: ColumnKey, v: ExcelJS.DataValidation) =>
    (games as unknown as { dataValidations: { add(address: string, v: ExcelJS.DataValidation): void } }).dataValidations.add(
      `${letter(key)}2:${letter(key)}${ROWS + 1}`,
      { allowBlank: true, showInputMessage: true, showErrorMessage: true, ...v },
    );
  const list = (key: ColumnKey, from: string, strict: boolean, prompt: string, error: string) =>
    add(key, {
      type: "list",
      formulae: [range.get(from)],
      errorStyle: strict ? "stop" : "warning",
      promptTitle: COLUMNS.find((c) => c.key === key)!.header,
      prompt,
      errorTitle: strict ? "Pick from the list" : "Not on the list",
      error,
    });
  list("showType", "showTypes", true, "Pick the show type.", "Pick a show type from the list. Add new ones on Staff › Show Types first.");
  list("showType2", "showTypes", true, "Optional second crew on the same game.", "Pick a show type from the list, or leave it blank.");
  list(
    "sport",
    "sports",
    false,
    "Needed for show types with sports, like Videoboard.",
    "That sport isn't on the list. Keep it only if your show type has it.",
  );
  list("level", "levels", true, "Linear shows only. Blank = starting level.", "Pick Level 1, 2 or 3, or leave it blank.");
  list("format", "formats", true, "Usual, or a smaller crew like PCR-C.", "Pick a show format from the list, or leave it blank.");
  list("venue", "venues", false, "Pick or type a venue.", "That venue isn't on the list yet. Keep it to use it anyway.");
  list("outlet", "networks", false, "Pick or type a network.", "That network isn't on the list yet. Keep it to use it anyway.");
  add("date", {
    type: "date",
    operator: "greaterThan",
    formulae: [new Date(Date.UTC(2020, 0, 1))],
    promptTitle: "Date",
    prompt: "Like 3/6/2027.",
    errorTitle: "Not a date",
    error: "Type a date like 3/6/2027.",
  });
  for (const k of ["call", "onAir", "end"] as const)
    add(k, {
      type: "decimal",
      operator: "between",
      formulae: [0, 0.99999],
      promptTitle: COLUMNS.find((c) => c.key === k)!.header,
      prompt: "A time like 5:30 PM.",
      errorTitle: "Not a time",
      error: "Type a time like 5:30 PM (no date).",
    });
  // Light bands, so a long month is easy to read across.
  for (let r = 2; r <= ROWS + 1; r += 2)
    for (let c = 1; c <= COLUMNS.length; c++) games.getRow(r).getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: TINT } };

  // Examples: on their own sheet, so they're never imported by mistake.
  for (const e of examples) sample.addRow(Object.fromEntries(COLUMNS.map((c) => [c.key, e[c.key] ?? ""])));

  // How To.
  howTo.columns = [
    { key: "a", width: 20 },
    { key: "b", width: 12 },
    { key: "c", width: 70 },
    { key: "d", width: 40 },
  ];
  howTo.getCell("A1").value = title;
  howTo.getCell("A1").font = { bold: true, size: 16, color: { argb: BRAND } };
  const steps = [
    "1. Make a copy of this file for the month. Fill in the Games sheet, one game per row. Don't rename the column headers.",
    "2. Use the dropdowns. Show Type, Second Show Type, Show Level and Show Format only take values from their list.",
    "3. In CallTime: Schedule › Tools › Import Schedule, choose this file, check the list it shows you, then Import.",
    "4. Each game gets its show type's usual crew as empty spots (its sport's crew, its level's, or the show format's). Nothing is sent until you Publish.",
    "5. Games already on the schedule (same name and call time) are left out, so you can fix a row and import the same file again.",
    "Only the first sheet (Games) is imported. The Examples sheet shows filled-in rows to copy.",
  ];
  steps.forEach((s, i) => (howTo.getCell(`A${i + 3}`).value = s));
  const head = steps.length + 4;
  howTo.getRow(head).values = ["Column", "Needed?", "What to put", "Dropdown"];
  howTo.getRow(head).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } };
  });
  const dropdown: Partial<Record<ColumnKey, string>> = {
    showType: "Yes, from the list",
    showType2: "Yes, from the list",
    sport: "Yes, or type another",
    level: "Yes, from the list",
    format: "Yes, from the list",
    venue: "Yes, or type another",
    outlet: "Yes, or type another",
  };
  COLUMNS.forEach((c, i) => {
    const row = howTo.getRow(head + 1 + i);
    row.values = [c.header, c.need, c.help, dropdown[c.key] ?? ""];
    row.alignment = { wrapText: true, vertical: "top" };
  });
  const after = head + COLUMNS.length + 2;
  howTo.getCell(`A${after}`).value =
    "Editing the dropdowns: right-click a sheet tab › Unhide › Lists. Add or change values under each heading (show types must match Staff › Show Types exactly).";
  howTo.getCell(`A${after + 1}`).value =
    "Tip: the Import Schedule page's Excel link for Games builds this file with your department's current show types, sports, venues and formats.";
  return book;
}
