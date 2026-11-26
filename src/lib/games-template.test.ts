import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { planGames } from "@/lib/game-import";
import { buildGamesTemplate } from "@/lib/games-template";
import { readGrid } from "@/lib/staff-import";

const lists = {
  showTypes: ["Digital broadcast", "Linear broadcast", "Videoboard"],
  sports: ["Baseball", "Softball", "baseball"],
  levels: 3,
  formats: ["PCR-C"],
  venues: ["Plainsman Park"],
  networks: ["SEC Network+"],
};

async function fileOf(book: ExcelJS.Workbook) {
  return new File([await book.xlsx.writeBuffer()], "march.xlsx");
}

describe("buildGamesTemplate", () => {
  it("is a games file the import reads, with the Games sheet first and dropdowns from the Lists sheet", async () => {
    const book = buildGamesTemplate(lists, [
      { date: "3/7/2027", title: "Baseball vs. Georgia", showType: "Digital broadcast", call: "11:30 AM", end: "4:30 PM" },
    ]);
    expect(book.worksheets.map((s) => s.name)).toEqual(["Games", "How To", "Examples", "Lists"]);
    expect(book.getWorksheet("Lists")!.state).toBe("hidden");
    const dv = (book.getWorksheet("Games") as unknown as { dataValidations: { model: Record<string, ExcelJS.DataValidation> } }).dataValidations
      .model;
    expect(dv["C2:C401"]).toMatchObject({ type: "list", formulae: ["Lists!$A$2:$A$60"], errorStyle: "stop" });
    expect(dv["E2:E401"]).toMatchObject({ formulae: ["Lists!$C$2:$C$60"] });
    const lists2 = book.getWorksheet("Lists")!;
    expect([2, 3, 4].map((r) => lists2.getCell(`B${r}`).value)).toEqual(["Baseball", "Softball", null]);
    expect([2, 3].map((r) => lists2.getCell(`D${r}`).value)).toEqual(["Usual", "PCR-C"]);

    // Filled in like Jake would: typed dates and times are Excel dates, dropdown values are text.
    const games = book.getWorksheet("Games")!;
    games.getRow(2).values = [
      new Date(Date.UTC(2027, 2, 7)),
      "Baseball vs. Georgia",
      "Digital broadcast",
      "Baseball",
      "",
      "PCR-C",
      "",
      new Date(Date.UTC(1899, 11, 30, 11, 30)),
      new Date(Date.UTC(1899, 11, 30, 13)),
      new Date(Date.UTC(1899, 11, 30, 16, 30)),
      "Plainsman Park",
      "SEC Network+",
    ];
    games.getRow(4).values = [
      new Date(Date.UTC(2027, 2, 9)),
      "Softball vs. Florida",
      "Linear broadcast",
      "Softball",
      "Level 2",
      "Usual",
      "",
      "3:00 PM",
      "6:00 PM",
      "9:30 PM",
    ];
    const grid = await readGrid(await fileOf(book));
    if ("error" in grid) throw new Error(grid.error);
    const plan = planGames(grid, [
      { id: 1, name: "Digital broadcast" },
      { id: 2, name: "Linear broadcast" },
    ]);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.problems).toEqual([]);
    expect(plan.games).toHaveLength(2);
    expect(plan.games[0]).toMatchObject({
      callTime: "2027-03-07 11:30:00",
      startsAt: "2027-03-07 13:00:00",
      endsAt: "2027-03-07 16:30:00",
      sport: "Baseball",
      format: "PCR-C",
      level: null,
      venue: "Plainsman Park",
    });
    expect(plan.games[1]).toMatchObject({ title: "Softball vs. Florida", level: 2, format: null, showTypeId: 2 });
  });

  it("offers Level 1 to 3 when no show type has levels yet", () => {
    const book = buildGamesTemplate({ ...lists, levels: 0 }, []);
    const sheet = book.getWorksheet("Lists")!;
    expect([2, 3, 4, 5].map((r) => sheet.getCell(`C${r}`).value)).toEqual(["Level 1", "Level 2", "Level 3", null]);
  });
});
