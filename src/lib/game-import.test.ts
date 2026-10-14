import { describe, expect, it } from "vitest";
import { parseTime, planGames } from "@/lib/game-import";

describe("parseTime", () => {
  it("reads the ways times get typed", () => {
    expect(parseTime("5:30 PM")).toBe("17:30");
    expect(parseTime("5:30p")).toBe("17:30");
    expect(parseTime("5 p.m.")).toBe("17:00");
    expect(parseTime("12:15 am")).toBe("00:15");
    expect(parseTime("12 PM")).toBe("12:00");
    expect(parseTime("17:30")).toBe("17:30");
    expect(parseTime("1730")).toBe("17:30");
    expect(parseTime("noon")).toBe("12:00");
    expect(parseTime("0.75")).toBe("18:00");
    expect(parseTime(new Date(Date.UTC(1899, 11, 30, 19, 5)))).toBe("19:05");
    expect(parseTime("")).toBeUndefined();
  });
  it("turns down what isn't a time", () => {
    expect(parseTime("TBA")).toBeNull();
    expect(parseTime("17")).toBeNull();
    expect(parseTime("13 pm")).toBeNull();
    expect(parseTime("5:75 pm")).toBeNull();
  });
});

describe("planGames", () => {
  const types = [
    { id: 1, name: "Digital broadcast" },
    { id: 2, name: "Football videoboard" },
  ];

  it("reads games, matching show types and columns loosely", () => {
    const grid = [
      ["Fall 2026 schedule"],
      ["Date", "Opponent", "Show Type", "Crew call", "Kickoff", "End time", "Location", "TV"],
      ["10/17/2026", "Football vs. LSU", "football VIDEOBOARD", "2:00 PM", "6:00 PM", "11:30 PM", "Jordan-Hare", "ESPN"],
      ["2026-10-20", "Volleyball vs. UGA", "Digital broadcast", "17:00", "", "21:00", "", ""],
      ["10/24/2026", "Late game", "Digital broadcast", "9:00 PM", "10 PM", "1:00 AM", "", ""],
      ["", "", "", "", "", "", "", ""],
    ];
    const r = planGames(grid, types);
    if ("error" in r) throw new Error(r.error);
    expect(r.problems).toEqual([]);
    expect(r.games).toHaveLength(3);
    expect(r.games[0]).toMatchObject({
      line: 3,
      title: "Football vs. LSU",
      showTypeId: 2,
      callTime: "2026-10-17 14:00:00",
      startsAt: "2026-10-17 18:00:00",
      endsAt: "2026-10-17 23:30:00",
      venue: "Jordan-Hare",
      outlet: "ESPN",
    });
    expect(r.games[1]).toMatchObject({ callTime: "2026-10-20 17:00:00", startsAt: "2026-10-20 17:00:00", venue: null });
    expect(r.games[2]).toMatchObject({ startsAt: "2026-10-24 22:00:00", endsAt: "2026-10-25 01:00:00" });
  });

  it("lists rows it can't read, with why", () => {
    const grid = [
      ["Date", "Game", "Show type", "Call", "End"],
      ["10/17/2026", "", "Digital broadcast", "5 PM", "9 PM"],
      ["13/45/2026", "Bad date", "Digital broadcast", "5 PM", "9 PM"],
      ["10/17/2026", "Bad type", "Radio", "5 PM", "9 PM"],
      ["10/17/2026", "Bad time", "Digital broadcast", "TBA", "9 PM"],
    ];
    const r = planGames(grid, types);
    if ("error" in r) throw new Error(r.error);
    expect(r.games).toEqual([]);
    expect(r.problems.map((p) => p.message)).toEqual([
      "Needs the game's name.",
      'Couldn\'t read the date "13/45/2026". Use a date like 10/17/2026.',
      'There\'s no show type called "Radio".',
      'Couldn\'t read the call time "TBA". Use a time like 5:30 PM.',
    ]);
  });

  it("asks for the columns it needs", () => {
    expect(planGames([["Date", "Game", "Show type", "Venue"]], types)).toEqual({ error: "The file needs these columns: Call time, End." });
  });
});
