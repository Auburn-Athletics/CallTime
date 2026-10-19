import { describe, expect, it } from "vitest";
import { adjustUnits, periodStartFor, pickPeriod } from "./pay-period";

describe("pay periods", () => {
  const anchor = "2026-01-04";
  it("finds the period a day is in, 14 days at a time from the anchor", () => {
    expect(periodStartFor("2026-01-04", anchor)).toBe("2026-01-04");
    expect(periodStartFor("2026-01-17", anchor)).toBe("2026-01-04");
    expect(periodStartFor("2026-01-18", anchor)).toBe("2026-01-18");
    expect(periodStartFor("2026-10-15", anchor)).toBe("2026-10-11");
  });
  it("works for days before the anchor", () => {
    expect(periodStartFor("2026-01-03", anchor)).toBe("2025-12-21");
    expect(periodStartFor("2025-12-21", anchor)).toBe("2025-12-21");
  });
  it("snaps a start date to its period and gives the 14-day range", () => {
    expect(pickPeriod("2026-10-20", anchor)).toEqual({ from: "2026-10-11", to: "2026-10-24", end: "2026-10-25" });
  });
  it("rounds units up to the next quarter for Adjusted Unit", () => {
    const cases: [number, number][] = [
      [3, 3],
      [3.01, 3.25],
      [3.24, 3.25],
      [3.25, 3.25],
      [3.26, 3.5],
      [3.49, 3.5],
      [3.5, 3.5],
      [3.51, 3.75],
      [3.74, 3.75],
      [3.75, 3.75],
      [3.76, 4],
      [0, 0],
      [27.3, 27.5],
    ];
    for (const [units, adjusted] of cases) expect(adjustUnits(units)).toBe(adjusted);
  });
});
