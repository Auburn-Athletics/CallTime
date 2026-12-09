import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildGlance, diffSheets, guessKind, isCrewSource, readProductionBook, sameTeam, type BookData } from "@/lib/production-book";

// Production Books (Jake, 2026-12-09): reading a game's production book and what crew see from it.

async function workbook(opts: { away?: string; tdSource?: string } = {}) {
  const wb = new ExcelJS.Workbook();
  const safety = wb.addWorksheet("Safety, Parking, & Crew");
  safety.getCell("B45").value = "Away Team:";
  safety.getCell("C45").value = opts.away ?? "Eastern Kentucky";
  const cam = wb.addWorksheet("Camera");
  cam.getCell("D2").value = "Sport:";
  cam.getCell("E2").value = "Mens Basketball";
  const head = [
    "PCRA Show Name",
    "Unique ID",
    "CCU/Source",
    "Location",
    "Venue Fiber",
    "Rack Room Fiber",
    "Body",
    "Config",
    "Lens",
    "Tripod",
    "HDX/Wireless Kit",
    "Fluid Head",
  ];
  head.forEach((h, i) => (cam.getCell(5, 4 + i).value = h));
  const rows = [
    ["Camera 1", "Location 1", "CCU 5", "Game", "New Main Left", "Truck 25", "Sony 3500-5", "Box", "Fujinon 55x", "Sachtler 1", "HDX 11", "Vinten 6"],
    ["Camera 3", "Location 3", "CCU 1", "Left Handheld", "FNL 3&4", "Truck 31", "Sony 4300-1", "Handheld", "Canon 14x", "", "", ""],
    ["Beauty Camera", "Location 10", "Arena 1-I-2", "Beauty Camera", "PTZ 5", "", "", "", "", "", "", ""],
    ["Camera 13", "Location 13", "TCOM-I-1", "Left Slam Cam", "FFL", "", "", "", "", "", "", ""],
    ["Camera 10", "Location 18", "TCOM-I-2", "Jackalope", "Freq 5950", "", "Ronin", "", "", "", "", ""],
    ["-"],
  ];
  rows.forEach((r, n) => r.forEach((v, i) => (cam.getCell(6 + n, 4 + i).value = v)));
  // The second table is for the other control room, and has the videoboard cameras.
  head.forEach((h, i) => (cam.getCell(20, 4 + i).value = i === 0 ? "PCRB Show Name" : h));
  [
    ["Camera 1", "Location 1", "CCU 5", "Game", "New Main Left", "", "Sony 3500-5", "", "", "", "", ""],
    ["Camera 3", "Location 37", "RF 1", "Video Board Wireless 1", "Freq 5930", "", "", "", "", "", "", ""],
    ["Camera 2", "Location 32", "CCU 4", "Video Board Tight", "New Main Right", "", "", "", "", "", "", ""],
    ["Camera 10", "Location 18", "TCOM-I-2", "Jackalope", "Freq 5950", "", "", "", "", "", "", ""],
  ].forEach((r, n) => r.forEach((v, i) => (cam.getCell(21 + n, 4 + i).value = v)));
  const replay = wb.addWorksheet("Replay");
  replay.getCell("F61").value = "Operator Assignments";
  ["Operator", "Machine", "Output Name", "Main Look", "Secondary Look"].forEach((h, i) => (replay.getCell(63, 6 + i).value = h));
  [
    ["Caden Harvey", "1-1", "Red", "Wide", "Tight"],
    ["Caden Harvey", "1-2", "Blue", "", ""],
    ["Cooper Taylor", "2-1", "X", "High", ""],
  ].forEach((r, n) => r.forEach((v, i) => (replay.getCell(64 + n, 6 + i).value = v)));
  const td = wb.addWorksheet("TD");
  ["Destination", "Source", "Show Name", "Notes"].forEach((h, i) => {
    td.getCell(8, 2 + i).value = h;
    td.getCell(8, 2 + i).font = { bold: true };
  });
  td.getCell("B9").value = "A-In-1";
  td.getCell("C9").value = "CCU 1";
  td.getCell("D9").value = "Camera 3";
  td.getCell("B10").value = "A-In-2";
  td.getCell("C10").value = opts.tdSource ?? "CCU 2";
  td.getCell("D10").value = "Camera 4";
  const eng = wb.addWorksheet("Engineering");
  eng.getCell("D2").value = "Mens Basketball";
  return Buffer.from(await wb.xlsx.writeBuffer());
}

describe("reading a production book", () => {
  it("finds the away team, sport, crew cameras and replay lines", async () => {
    const read = await readProductionBook("book.xlsx", new Uint8Array(await workbook()));
    expect(read.error).toBeUndefined();
    const book = read.book!;
    expect(book.awayTeam).toBe("Eastern Kentucky");
    expect(book.sport).toBe("Mens Basketball");
    // CCUs, RFs and TCOM-I-2 only (not the beauty camera or TCOM-I-1).
    expect(book.cameras.map((c) => c.ccu)).toEqual(["CCU 5", "CCU 1", "TCOM-I-2", "CCU 5", "RF 1", "CCU 4", "TCOM-I-2"]);
    expect(book.cameras[0]).toMatchObject({
      name: "Camera 1",
      location: "Game",
      venueFiber: "New Main Left",
      tripod: "Sachtler 1",
      fluidHead: "Vinten 6",
    });
    expect(book.replay).toHaveLength(3);
  });

  it("says why when it isn't a production book", async () => {
    expect((await readProductionBook("notes.pdf", new Uint8Array(1))).error).toMatch(/xlsx/);
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Sheet1").getCell("A1").value = "hello";
    const read = await readProductionBook("x.xlsx", new Uint8Array(Buffer.from(await wb.xlsx.writeBuffer())));
    expect(read.error).toMatch(/Camera sheet/);
  });

  it("matches the away team to the opponent loosely", () => {
    expect(sameTeam("Eastern Kentucky", "eastern kentucky")).toBe(true);
    expect(sameTeam("Mississippi St.", "Mississippi State")).toBe(true);
    expect(sameTeam("Florida", "Florida State")).toBe(false);
    expect(isCrewSource("TCOM-I-1")).toBe(false);
  });
});

describe("what each position sees", () => {
  const book = async (away?: string, tdSource?: string): Promise<BookData> =>
    (await readProductionBook("b.xlsx", new Uint8Array(await workbook({ away, tdSource })))).book!;

  it("gives camera ops the broadcast cameras and the videoboard crew theirs", async () => {
    const b = await book();
    const linear = buildGlance({ kind: "camera", book: b, prev: null, videoboard: false, personName: "A B", opponent: "Eastern Kentucky" })!;
    expect(linear.sections[0].cards!.map((c) => c.fields[0][1])).toEqual(["CCU 5", "CCU 1", "TCOM-I-2"]);
    // Empty columns are left out.
    expect(linear.sections[0].cards![1].fields.map((f) => f[0])).toEqual(["CCU", "Location", "Venue Fiber", "Body", "Config", "Lens"]);
    const board = buildGlance({ kind: "camera", book: b, prev: null, videoboard: true, personName: "A B", opponent: "" })!;
    expect(board.sections[0].cards!.map((c) => c.fields[1][1])).toEqual(["Video Board Wireless 1", "Video Board Tight", "Jackalope"]);
  });

  it("gives a replay operator only their own machines", async () => {
    const b = await book();
    const mine = buildGlance({ kind: "replay", book: b, prev: null, videoboard: false, personName: "caden  harvey", opponent: "" })!;
    expect(mine.sections[0].cards).toHaveLength(2);
    expect(mine.sections[0].cards![0]).toEqual({
      title: "Machine 1-1",
      fields: [
        ["Output Name", "Red"],
        ["Main Look", "Wide"],
        ["Secondary Look", "Tight"],
      ],
    });
    expect(buildGlance({ kind: "replay", book: b, prev: null, videoboard: false, personName: "Someone Else", opponent: "" })).toBeNull();
  });

  it("tells a TD what changed since the last book", async () => {
    const before = await book();
    const now = await book("Auburn Tech", "CCU 9");
    const glance = buildGlance({
      kind: "td",
      book: now,
      prev: { book: before, label: "the last home game" },
      videoboard: false,
      personName: "",
      opponent: "",
    })!;
    expect(glance.sections[0].lines).toEqual(["A-In-2 · Source: CCU 2 → CCU 9"]);
    expect(diffSheets(before.td, before.td)).toEqual([]);
  });
});

describe("comparing sheets", () => {
  // Two tables side by side, each with its own Destination heading, and rows matched by name even if one is added above.
  const sheet = (rowsA: string[][]): [number, number, string, 0 | 1][] => [
    ...["Destination", "Source", "Destination", "Source"].map((t, i) => [1, 2 + i, t, 1] as [number, number, string, 1]),
    ...rowsA.flatMap((r, n) => r.map((t, i) => [2 + n, 2 + i, t, 0] as [number, number, string, 0])),
  ];
  it("names the row and the heading, and tells the two tables apart", () => {
    const was = sheet([["A-In-1", "CCU 1", "B-In-1", "CCU 1"]]);
    const now = sheet([
      ["A-In-0", "CCU 9", "B-In-0", "CCU 9"],
      ["A-In-1", "CCU 1", "B-In-1", "CCU 2"],
    ]);
    expect(diffSheets(was, now)).toEqual(
      ["A-In-0 · Source: CCU 9", "Added: A-In-0 (CCU 9)", "Added: B-In-0 (CCU 9)", "B-In-1 · Source: CCU 1 → CCU 2"].filter(
        (l) => l.startsWith("Added") || l.startsWith("B-In-1"),
      ),
    );
  });
});

describe("guessing a position's kind", () => {
  it("reads it from the name", () => {
    expect(guessKind("Camera 1")).toBe("camera");
    expect(guessKind("Replay Operator")).toBe("replay");
    expect(guessKind("TD")).toBe("td");
    expect(guessKind("E2")).toBe("engineer");
    expect(guessKind("A1")).toBe("none");
  });
});
