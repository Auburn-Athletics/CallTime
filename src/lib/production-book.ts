import ExcelJS from "exceljs";
import JSZip from "jszip";

// Production Books (Jake, 2026-12-09): the tech book the production team makes for every game (an .xlsx). An
// administrator or scheduler uploads it on the game; only the facts crew need are read and kept, never the file.

export type BookCamera = {
  /** Which control room's table it's in: "A" (PCRA), "B" (PCRB, which has the videoboard cameras), or "" when the book has one table. */
  room: string;
  name: string;
  ccu: string;
  location: string;
  venueFiber: string;
  body: string;
  config: string;
  lens: string;
  tripod: string;
  hdx: string;
  fluidHead: string;
};
export type ReplayRow = { operator: string; machine: string; output: string; main: string; secondary: string };
/** A sheet kept to compare with the next book: [row, column, text, bold 0 or 1] for each cell that has something in it. */
export type SheetCells = [number, number, string, 0 | 1][];
export type BookData = {
  v: 1;
  sport: string;
  awayTeam: string;
  /** Cameras whose CCU/Source is a CCU, an RF or TCOM-I-2, in the book's order. */
  cameras: BookCamera[];
  replay: ReplayRow[];
  td: SheetCells;
  eng: SheetCells;
};

const MAX_ROWS = 400;
const MAX_COLS = 80;

/** What a cell shows, trimmed; "-" and "0" (what the book uses for nothing) count as empty. */
const blank = (t: string) => t === "" || t === "-" || t === "0";

function cellText(cell: ExcelJS.Cell): string {
  try {
    // The rest of a merged range repeats the first cell's text.
    if (cell.isMerged && cell.master !== cell) return "";
    const text = String(cell.text ?? "")
      .replace(/\s+/g, " ")
      .trim();
    return text === "[object Object]" ? "" : text;
  } catch {
    return "";
  }
}

function sheetNamed(wb: ExcelJS.Workbook, start: string): ExcelJS.Worksheet | undefined {
  return wb.worksheets.find((w) => w.name.trim().toLowerCase().startsWith(start.toLowerCase()));
}

/** The sheet as a grid of text, up to MAX_ROWS by MAX_COLS. */
function grid(ws: ExcelJS.Worksheet): { text: string[][]; bold: boolean[][] } {
  const text: string[][] = [];
  const bold: boolean[][] = [];
  const rows = Math.min(ws.rowCount, MAX_ROWS);
  for (let r = 1; r <= rows; r++) {
    const row = ws.getRow(r);
    const t: string[] = [];
    const b: boolean[] = [];
    for (let c = 1; c <= Math.min(Math.max(ws.columnCount, row.cellCount), MAX_COLS); c++) {
      const cell = row.getCell(c);
      t[c] = cellText(cell);
      b[c] = !!cell.font?.bold;
    }
    text[r] = t;
    bold[r] = b;
  }
  return { text, bold };
}

const cellsOf = (g: ReturnType<typeof grid>): SheetCells => {
  const out: SheetCells = [];
  g.text.forEach((row, r) => {
    row?.forEach((t, c) => {
      if (t) out.push([r, c, t, g.bold[r]?.[c] ? 1 : 0]);
    });
  });
  return out;
};

/** The text just right of a label like "Away Team:", on its row. */
function valueAfter(g: ReturnType<typeof grid>, label: RegExp): string {
  for (const row of g.text) {
    if (!row) continue;
    for (let c = 1; c < row.length; c++) {
      if (row[c] && label.test(row[c])) {
        for (let k = c + 1; k < row.length; k++) if (row[k]) return row[k];
      }
    }
  }
  return "";
}

const CAMERA_COLUMNS: [Exclude<keyof BookCamera, "room">, RegExp][] = [
  ["name", /show name/i],
  ["ccu", /^ccu\/source$/i],
  ["location", /^location$/i],
  ["venueFiber", /venue fiber/i],
  ["body", /^body$/i],
  ["config", /^config/i],
  ["lens", /^lens/i],
  ["tripod", /^tripod/i],
  ["hdx", /^hdx/i],
  ["fluidHead", /fluid head/i],
];

/** Crew cameras (Jake, 2026-12-09): a CCU, an RF, or TCOM-I-2 (the Ronin camera) in the CCU/Source column. */
export const isCrewSource = (ccu: string) => /^(ccu|rf)\b/i.test(ccu) || /^tcom-i-2$/i.test(ccu);

function readCameras(ws: ExcelJS.Worksheet | undefined): BookCamera[] | null {
  if (!ws) return null;
  const g = grid(ws);
  // The Camera sheet has a table for each control room (PCRA, then PCRB), each with its own heading row.
  const headerRows = g.text.flatMap((row, r) => (row?.some((t) => /^ccu\/source$/i.test(t)) ? [r] : []));
  if (!headerRows.length) return null;
  const out: BookCamera[] = [];
  for (const [n, headerRow] of headerRows.entries()) {
    const col: Partial<Record<Exclude<keyof BookCamera, "room">, number>> = {};
    g.text[headerRow].forEach((t, c) => {
      for (const [key, re] of CAMERA_COLUMNS) if (col[key] === undefined && re.test(t)) col[key] = c;
    });
    if (col.ccu === undefined) continue;
    const room = /pcr\s*([a-z])\b/i.exec(g.text[headerRow][col.name ?? 0] ?? "")?.[1]?.toUpperCase() ?? "";
    for (let r = headerRow + 1; r < (headerRows[n + 1] ?? g.text.length); r++) {
      const row = g.text[r];
      if (!row) continue;
      const ccu = row[col.ccu] ?? "";
      if (!isCrewSource(ccu)) continue;
      const get = (k: Exclude<keyof BookCamera, "room">) => {
        const c = col[k];
        const t = c === undefined ? "" : (row[c] ?? "");
        return blank(t) ? "" : t;
      };
      out.push({
        room,
        name: get("name"),
        ccu,
        location: get("location"),
        venueFiber: get("venueFiber"),
        body: get("body"),
        config: get("config"),
        lens: get("lens"),
        tripod: get("tripod"),
        hdx: get("hdx"),
        fluidHead: get("fluidHead"),
      });
    }
  }
  return out;
}

function readReplay(ws: ExcelJS.Worksheet | undefined): ReplayRow[] {
  if (!ws) return [];
  const g = grid(ws);
  const headerRow = g.text.findIndex((row) => row?.some((t) => /^operator$/i.test(t)) && row.some((t) => /^output name$/i.test(t)));
  if (headerRow < 1) return [];
  const col: Record<string, number> = {};
  g.text[headerRow].forEach((t, c) => {
    if (/^operator$/i.test(t)) col.operator = c;
    else if (/^machine$/i.test(t)) col.machine = c;
    else if (/^output name$/i.test(t)) col.output = c;
    else if (/^main look$/i.test(t)) col.main = c;
    else if (/^secondary look$/i.test(t)) col.secondary = c;
  });
  const out: ReplayRow[] = [];
  for (let r = headerRow + 1; r < Math.min(g.text.length, headerRow + 80); r++) {
    const row = g.text[r];
    const get = (k: string) => {
      const t = col[k] === undefined ? "" : (row?.[col[k]] ?? "");
      return blank(t) ? "" : t;
    };
    if (!get("operator")) continue;
    out.push({ operator: get("operator"), machine: get("machine"), output: get("output"), main: get("main"), secondary: get("secondary") });
  }
  return out;
}

/** Takes every `<name .../>` or `<name ...>...</name>` out of a sheet's XML (plain searching, no pattern matching). */
function cutElements(xml: string, name: string): string {
  let out = xml;
  for (let from = out.indexOf(`<${name}`); from !== -1; from = out.indexOf(`<${name}`, from)) {
    const next = out[from + name.length + 1];
    if (next !== " " && next !== ">" && next !== "/") {
      from += 1;
      continue;
    }
    const tagEnd = out.indexOf(">", from);
    if (tagEnd === -1) break;
    const end = out[tagEnd - 1] === "/" ? tagEnd + 1 : out.indexOf(`</${name}>`, tagEnd) + `</${name}>`.length;
    if (end < tagEnd + 1) break;
    out = out.slice(0, from) + out.slice(end);
  }
  return out;
}

/**
 * Production books carry logos, drawings and spreadsheet tables that only slow reading down (and trip up the reader).
 * Only the cells and their bold headings matter, so those parts are left out before it loads.
 */
async function trimmed(bytes: Uint8Array): Promise<Buffer> {
  const zip = await JSZip.loadAsync(bytes);
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/(media|drawings|tables|embeddings|ctrlProps|printerSettings)\//.test(name)) zip.remove(name);
    else if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
      let xml = await zip.file(name)!.async("string");
      for (const tag of ["tableParts", "drawing", "legacyDrawing", "picture", "controls"]) xml = cutElements(xml, tag);
      zip.file(name, xml);
    }
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

export type ReadBook = { error: string; book?: undefined } | { error?: undefined; book: BookData };

/** Reads an uploaded production book (.xlsx). Anything that isn't one comes back as a plain-words error. */
export async function readProductionBook(fileName: string, bytes: Uint8Array): Promise<ReadBook> {
  if (!/\.xlsx$/i.test(fileName)) return { error: "Choose the production book as an .xlsx Excel file." };
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load((await trimmed(bytes)) as unknown as ArrayBuffer);
  } catch {
    return { error: "That file couldn't be opened as an Excel workbook." };
  }
  const cameras = readCameras(sheetNamed(wb, "camera"));
  if (!cameras) return { error: "This doesn't look like a production book: it has no Camera sheet with a CCU/Source column." };
  const safety = sheetNamed(wb, "safety");
  const replaySheet = sheetNamed(wb, "replay");
  const safetyGrid = safety ? grid(safety) : null;
  let awayTeam = safetyGrid ? valueAfter(safetyGrid, /^away team:?$/i) : "";
  if (!awayTeam && replaySheet) {
    for (const row of grid(replaySheet).text) {
      const m = row?.map((t) => /^away ?team:\s*(.+)$/i.exec(t ?? "")).find(Boolean);
      if (m) awayTeam = m[1].trim();
    }
  }
  if (!awayTeam) return { error: "This book doesn't say who the Away Team is (it's on the Safety, Parking, & Crew sheet)." };
  const cam = sheetNamed(wb, "camera");
  const sport = cam ? valueAfter(grid(cam), /^sport:?$/i) : "";
  const td = sheetNamed(wb, "td");
  const eng = sheetNamed(wb, "engineering");
  return {
    book: {
      v: 1,
      sport,
      awayTeam,
      cameras,
      replay: readReplay(replaySheet),
      td: td ? cellsOf(grid(td)) : [],
      eng: eng ? cellsOf(grid(eng)) : [],
    },
  };
}

// ---------- Matching a book to a game ----------

const normTeam = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !["university", "univ", "college", "the", "of"].includes(w))
    .map((w) => (w === "st" ? "state" : w))
    .join(" ");

/** Whether the book's Away Team is the game's opponent (case, "University" and "St." vs "State" don't matter). */
export const sameTeam = (a: string, b: string) => !!normTeam(a) && normTeam(a) === normTeam(b);

export const parseBook = (json: string): BookData | null => {
  try {
    const b = JSON.parse(json) as BookData;
    return b && b.v === 1 && Array.isArray(b.cameras) ? b : null;
  } catch {
    return null;
  }
};

// ---------- What changed since the last book ----------

const MAX_CHANGES = 100;
const letter = (c: number) => {
  let s = "";
  for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

type Rows = Map<string, { order: number; key: string; cells: Map<number, string> }>;

function rowsOf(cells: SheetCells, blockOf: (c: number) => number): { rows: Rows; headerAbove: (r: number, c: number) => string } {
  const byRow = new Map<number, Map<number, [string, boolean]>>();
  for (const [r, c, t, b] of cells) {
    if (!byRow.has(r)) byRow.set(r, new Map());
    byRow.get(r)!.set(c, [t, b === 1]);
  }
  const rows: Rows = new Map();
  const seen = new Map<string, number>();
  for (const r of [...byRow.keys()].sort((a, b) => a - b)) {
    const row = byRow.get(r)!;
    const blocks = new Map<number, [number, [string, boolean]][]>();
    for (const [c, v] of [...row.entries()].sort((a, b) => a[0] - b[0])) {
      const b = blockOf(c);
      if (!blocks.has(b)) blocks.set(b, []);
      blocks.get(b)!.push([c, v]);
    }
    for (const [b, list] of blocks) {
      // A row of headings isn't data.
      if (list.every(([, v]) => v[1])) continue;
      const key = list[0][1][0];
      const dup = `${b}|${key}`;
      const n = (seen.get(dup) ?? 0) + 1;
      seen.set(dup, n);
      rows.set(`${dup}#${n}`, { order: r * 1000 + b, key, cells: new Map(list.map(([c, v]) => [c, v[0]])) });
    }
  }
  const headerAbove = (r: number, c: number) => {
    for (let k = r - 1; k >= 1; k--) {
      const cell = byRow.get(k)?.get(c);
      if (cell?.[1]) return cell[0];
    }
    return "";
  };
  return { rows, headerAbove };
}

/**
 * The changes from one book's TD or Engineering sheet to the next, in words. Rows are matched by the first thing in
 * them (A-In-3, Camera 4, M-PTZ 2), so adding a row doesn't make everything below it look changed.
 */
export function diffSheets(prev: SheetCells, cur: SheetCells): string[] {
  const used = new Set([...prev, ...cur].map((c) => c[1]));
  const blockStart = new Map<number, number>();
  let start = 0;
  for (let c = 1; c <= MAX_COLS + 1; c++) {
    if (used.has(c)) {
      if (!used.has(c - 1)) start = c;
      blockStart.set(c, start);
    }
  }
  // Tables side by side: a heading repeated along one row (Destination ... Destination), or a gap in it, starts the next one.
  const starts = new Set(blockStart.values());
  for (const cells of [prev, cur]) {
    const byRow = new Map<number, [number, string][]>();
    for (const [r, c, t, b] of cells) if (b === 1) byRow.set(r, [...(byRow.get(r) ?? []), [c, t.toLowerCase()]]);
    for (const heads of byRow.values()) {
      heads.sort((x, y) => x[0] - y[0]);
      for (const [i, [c, t]] of heads.entries()) {
        if (i === 0) continue;
        // A repeated first heading, or a gap in the heading row, starts another table.
        if (t === heads[0][1] || c - heads[i - 1][0] > 1) starts.add(c);
      }
    }
  }
  const sorted = [...starts].sort((x, y) => x - y);
  const blockOf = (c: number) => sorted.filter((x) => x <= c).pop() ?? c;
  const a = rowsOf(prev, blockOf);
  const b = rowsOf(cur, blockOf);
  const out: string[] = [];
  const keys = [...b.rows.keys()].sort((x, y) => b.rows.get(x)!.order - b.rows.get(y)!.order);
  const row = (id: string) => Number(Math.floor(b.rows.get(id)!.order / 1000));
  for (const id of keys) {
    const now = b.rows.get(id)!;
    const was = a.rows.get(id);
    if (!was) {
      const rest = [...now.cells.values()].slice(1).join(" · ");
      out.push(`Added: ${now.key}${rest ? ` (${rest})` : ""}`);
      continue;
    }
    for (const c of new Set([...now.cells.keys(), ...was.cells.keys()])) {
      const x = was.cells.get(c) ?? "";
      const y = now.cells.get(c) ?? "";
      if (x === y) continue;
      const head = b.headerAbove(row(id), c) || a.headerAbove(row(id), c) || `column ${letter(c)}`;
      out.push(`${now.key} · ${head}: ${x || "(blank)"} → ${y || "(blank)"}`);
    }
  }
  for (const [id, was] of a.rows) if (!b.rows.has(id)) out.push(`Removed: ${was.key}`);
  return out.length > MAX_CHANGES
    ? [...out.slice(0, MAX_CHANGES), `…and ${out.length - MAX_CHANGES} more changes. Open the book for the rest.`]
    : out;
}

// ---------- Show at a Glance ----------

export type PositionKind = "camera" | "replay" | "td" | "engineer" | "none";
export const KIND_LABEL: Record<PositionKind, string> = {
  camera: "Camera",
  replay: "Replay",
  td: "Technical Director",
  engineer: "Engineer",
  none: "None (no Show at a Glance)",
};

/** A first guess at what a position is from its name; Admin settings › Production Books can change each one. */
export function guessKind(name: string): PositionKind {
  if (/\breplay\b|\bevs\b/i.test(name)) return "replay";
  if (/\btd\b|technical director/i.test(name)) return "td";
  if (/engineer|\be[1-3]\b|\beic\b/i.test(name)) return "engineer";
  if (/camera|\bcam\b|handheld|ronin|jib|steadicam/i.test(name)) return "camera";
  return "none";
}

export type GlanceCard = { title: string; fields: [string, string][] };
export type GlanceSection = { heading: string; note?: string; cards?: GlanceCard[]; lines?: string[] };
export type GlanceData = { title: string; subtitle: string; sections: GlanceSection[] };

/** Videoboard cameras say so in the book's Location column. */
const isBoardCamera = (c: BookCamera) => /video ?board/i.test(c.location);

export function cameraSection(book: BookData, videoboard: boolean): GlanceSection {
  // Videoboard crews (the PCRB table when the book has one): the cameras the book calls Video Board, plus any RF or TCOM-I-2 camera.
  // Everyone else: the PCRA table without the Video Board cameras.
  const twoRooms = book.cameras.some((c) => c.room === "B");
  const list = videoboard
    ? book.cameras.filter((c) => (!twoRooms || c.room === "B") && (isBoardCamera(c) || /^rf\b/i.test(c.ccu) || /^tcom-i-2$/i.test(c.ccu)))
    : book.cameras.filter((c) => !isBoardCamera(c) && c.room !== "B");
  const cards = list.map<GlanceCard>((c) => ({
    title: c.name || c.location || c.ccu,
    fields: (
      [
        ["CCU", c.ccu],
        ["Location", c.location],
        ["Venue Fiber", c.venueFiber],
        ["Body", c.body],
        ["Config", c.config],
        ["Lens", c.lens],
        ["Tripod", c.tripod],
        ["HDX", c.hdx],
        ["Fluid Head", c.fluidHead],
      ] as [string, string][]
    ).filter(([, v]) => v),
  }));
  return {
    heading: videoboard ? "Videoboard Cameras" : "Cameras",
    note: cards.length ? undefined : videoboard ? "No videoboard cameras are listed in this book." : "No cameras are listed in this book.",
    cards,
  };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Show at a Glance for one position's kind. Null when there's nothing in the book for them. */
export function buildGlance(input: {
  kind: PositionKind;
  book: BookData;
  prev: { book: BookData; label: string } | null;
  videoboard: boolean;
  personName: string;
  opponent: string;
}): GlanceData | null {
  const { kind, book, prev, videoboard } = input;
  const base = { title: "Show at a Glance", subtitle: `vs. ${input.opponent || book.awayTeam}` };
  const changes = (sheet: "td" | "eng", heading: string): GlanceSection => {
    if (!prev) return { heading, note: "There is no earlier book for this sport to compare with." };
    const lines = diffSheets(prev.book[sheet], book[sheet]);
    return { heading, note: lines.length ? prev.label : `Nothing changed since ${prev.label}.`, lines: lines.length ? lines : undefined };
  };
  if (kind === "camera") return { ...base, sections: [cameraSection(book, videoboard)] };
  if (kind === "engineer") return { ...base, sections: [cameraSection(book, videoboard), changes("eng", "Engineering Changes")] };
  if (kind === "td") return { ...base, sections: [changes("td", "TD Changes")] };
  if (kind === "replay") {
    const me = norm(input.personName);
    const mine = book.replay.filter((r) => norm(r.operator) === me);
    if (!mine.length) return null;
    return {
      ...base,
      sections: [
        {
          heading: "Your Replay Setup",
          cards: mine.map((r) => ({
            title: r.machine ? `Machine ${r.machine}` : "Your machine",
            fields: (
              [
                ["Output Name", r.output],
                ["Main Look", r.main],
                ["Secondary Look", r.secondary],
              ] as [string, string][]
            ).filter(([, v]) => v),
          })),
        },
      ],
    };
  }
  return null;
}
