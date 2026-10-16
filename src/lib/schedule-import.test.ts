import { describe, expect, it } from "vitest";
import { gameKey, isScheduleFile, planSchedule } from "@/lib/schedule-import";

const types = [
  { id: 1, name: "Digital broadcast" },
  { id: 2, name: "Camera Training" },
];
const positions = [
  { id: 10, name: "Camera" },
  { id: 11, name: "Replay" },
];
const people = [
  { id: 5, firstName: "Riley", lastName: "Carter", email: "rc@example.edu" },
  { id: 6, firstName: "Sam", lastName: "Lee", email: null },
  { id: 7, firstName: "Sam", lastName: "Lee", email: "sam2@example.edu" },
];
// The columns Export Schedule writes.
const EXPORT = ["Date", "Day", "Game", "Show Type", "Venue", "Position", "Employee", "Call Time", "End Time", "Hours", "Status"];

describe("planSchedule", () => {
  it("reads an Export Schedule file back in", () => {
    const grid = [
      EXPORT,
      [
        "2026-10-17",
        "Saturday",
        "Volleyball vs. LSU",
        "Digital broadcast",
        "Neville Arena",
        "Camera",
        "Riley Carter",
        "4:30 PM",
        "9:00 PM",
        "4.50",
        "Published",
      ],
      ["2026-10-17", "Saturday", "Volleyball vs. LSU", "digital broadcast", "", "replay", "", "11:00 PM", "1:00 AM", "2.00", "Open shift"],
      ["2026-10-17", "Saturday", "Volleyball vs. LSU", "Digital broadcast", "", "Camera", "Carter, Riley", "5:00 PM", "5:00 PM", "", ""],
    ];
    expect(isScheduleFile(grid)).toBe(true);
    const plan = planSchedule(grid, types, positions, people);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.problems).toEqual([]);
    expect(plan.shifts.map((s) => [s.positionId, s.personId, s.startsAt, s.endsAt, s.pickup, s.venue])).toEqual([
      [10, 5, "2026-10-17 16:30:00", "2026-10-17 21:00:00", false, "Neville Arena"],
      [11, null, "2026-10-17 23:00:00", "2026-10-18 01:00:00", true, null],
      [10, 5, "2026-10-17 17:00:00", "2026-10-18 17:00:00", false, null],
    ]);
    expect(new Set(plan.shifts.map(gameKey)).size).toBe(1);
  });

  it("explains rows it can't use", () => {
    const grid = [
      ["Date", "Game", "Show Type", "Position", "Employee", "Call Time", "End Time"],
      ["10/17/2026", "A", "Football", "Camera", "", "4 PM", "8 PM"],
      ["10/17/2026", "B", "Digital broadcast", "Grip", "", "4 PM", "8 PM"],
      ["10/17/2026", "C", "Digital broadcast", "Camera", "Pat Doe", "4 PM", "8 PM"],
      ["10/17/2026", "D", "Digital broadcast", "Camera", "Sam Lee", "4 PM", "8 PM"],
      ["10/17/2026", "E", "Digital broadcast", "Camera", "sam2@example.edu", "TBA", "8 PM"],
      ["10/17/2026", "F", "Digital broadcast", "Camera", "SAM2@example.edu", "4 PM", "8 PM"],
    ];
    const plan = planSchedule(grid, types, positions, people);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.problems.map((p) => p.message)).toEqual([
      `There's no show type called "Football".`,
      `There's no position called "Grip".`,
      `There's no employee named "Pat Doe".`,
      `More than one employee is named "Sam Lee". Use their email instead.`,
      `Couldn't read the call time "TBA". Use a time like 5:30 PM.`,
    ]);
    expect(plan.shifts.map((s) => [s.title, s.personId])).toEqual([["F", 7]]);
  });

  it("needs the main columns, and a games list isn't a schedule file", () => {
    expect(isScheduleFile([["Date", "Game", "Show type", "Call time", "End"]])).toBe(false);
    const plan = planSchedule([["Date", "Game", "Position", "Employee"]], types, positions, people);
    expect(plan).toEqual({ error: "The file needs these columns: Show Type, Call Time, End Time." });
  });

  it("lets a training leave the game blank, one session per start time", () => {
    const grid = [
      ["Date", "Game", "Show Type", "Position", "Employee", "Call Time", "End Time"],
      ["10/20/2026", "", "Camera Training", "Camera", "Riley Carter", "2 PM", "4 PM"],
      ["10/20/2026", "", "Camera Training", "Replay", "", "2 PM", "4 PM"],
      ["10/20/2026", "", "Camera Training", "Camera", "", "6 PM", "8 PM"],
      ["10/20/2026", "", "Digital broadcast", "Camera", "", "6 PM", "8 PM"],
    ];
    const plan = planSchedule(grid, types, positions, people);
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.problems.map((p) => [p.line, p.message])).toEqual([[5, "Needs the game's name."]]);
    expect(plan.shifts.map((s) => s.title)).toEqual(["Camera Training", "Camera Training", "Camera Training"]);
    expect(new Set(plan.shifts.map(gameKey)).size).toBe(2);
  });
});
