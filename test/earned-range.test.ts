import { describe, expect, it } from "vitest";
import { askedRange, closedPeriods, openSegments } from "@/lib/earned-range";

// What I've Earned (Jake, 2026-12-13): which days of pay a student may see. Biweekly periods counted from Sunday 2026-01-04.
const anchor = "2026-01-04";
const base = { anchor, length: "biweekly" as const };
const today = "2026-12-14";

describe("closed pay periods", () => {
  it("lists none until a pay period is closed", () => {
    expect(closedPeriods({ ...base, closedThrough: null, today })).toEqual([]);
  });

  it("lists only whole periods that end on or before the closed-through day", () => {
    // Periods run Sun Nov 8 – Sat Nov 21, Sun Nov 22 – Sat Dec 5, then Sun Dec 6 – Sat Dec 19 (not over yet).
    const mid = closedPeriods({ ...base, closedThrough: "2026-12-02", today });
    expect(mid[0]).toEqual({ from: "2026-11-08", to: "2026-11-21", end: "2026-11-22" });
    const all = closedPeriods({ ...base, closedThrough: "2026-12-05", today });
    expect(all[0]).toEqual({ from: "2026-11-22", to: "2026-12-05", end: "2026-12-06" });
    expect(all[1].from).toBe("2026-11-08");
  });

  it("never lists a period that hasn't ended, even if it was closed through", () => {
    expect(closedPeriods({ ...base, closedThrough: "2026-12-26", today }).every((p) => p.to < today)).toBe(true);
  });
});

describe("asking for a range", () => {
  const latest = { from: "2026-11-22", to: "2026-12-05", end: "2026-12-06" };
  const ctx = { today, ...base, latest };
  it("picks a pay period, defaulting to the latest open one", () => {
    expect(askedRange("period", {}, ctx)).toEqual({ from: "2026-11-22", to: "2026-12-05" });
    expect(askedRange("period", { start: "2026-11-10" }, ctx)).toEqual({ from: "2026-11-08", to: "2026-11-21" });
    expect(askedRange("period", {}, { ...ctx, latest: null })).toBeNull();
  });
  it("covers a month and the year to date", () => {
    expect(askedRange("month", { month: "2026-02" }, ctx)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(askedRange("month", { month: "2026-12" }, ctx)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(askedRange("ytd", {}, ctx)).toEqual({ from: "2026-01-01", to: today });
  });
  it("takes the student's own dates, in order and no longer than two years", () => {
    expect(askedRange("custom", { from: "2026-03-01", to: "2026-04-01" }, ctx)).toEqual({ from: "2026-03-01", to: "2026-04-01" });
    expect(askedRange("custom", { from: "2026-04-02", to: "2026-04-01" }, ctx)).toBeNull();
    expect(askedRange("custom", { from: "nope", to: "2026-04-01" }, ctx)).toBeNull();
    const long = askedRange("custom", { from: "2020-01-01", to: "2026-04-01" }, ctx)!;
    expect(long.to).toBe("2026-04-01");
    expect(long.from > "2024-01-01").toBe(true);
  });
});

describe("open segments", () => {
  const closed = closedPeriods({ ...base, closedThrough: "2026-12-05", today });
  it("cuts the range to the open periods and joins neighbours", () => {
    expect(openSegments({ from: "2026-11-15", to: "2026-12-02" }, closed, () => true)).toEqual([{ from: "2026-11-15", end: "2026-12-03" }]);
  });
  it("leaves out a period that still has unconfirmed time sheets", () => {
    const skip = (p: { from: string }) => p.from !== "2026-11-22";
    expect(openSegments({ from: "2026-10-25", to: "2026-12-05" }, closed, skip)).toEqual([{ from: "2026-10-25", end: "2026-11-22" }]);
  });
  it("shows nothing for days after the closed-through period", () => {
    expect(openSegments({ from: "2026-12-06", to: "2026-12-14" }, closed, () => true)).toEqual([]);
  });
});
