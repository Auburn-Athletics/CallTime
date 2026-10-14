import { describe, expect, it } from "vitest";
import { addDays, addMinutes, hoursBetween, instantOf, localOf, timeSince, weekStart } from "@/lib/time";

describe("hoursBetween", () => {
  it("counts an ordinary shift", () => {
    expect(hoursBetween("2026-10-17 14:30:00", "2026-10-17 19:00:00")).toBe(4.5);
  });

  it("counts a shift past midnight", () => {
    expect(hoursBetween("2026-10-17 22:00:00", "2026-10-18 02:00:00")).toBe(4);
  });

  it("never goes negative", () => {
    expect(hoursBetween("2026-10-17 19:00:00", "2026-10-17 14:00:00")).toBe(0);
  });

  it("adds the hour clocks fall back (Nov 1, 2026)", () => {
    expect(hoursBetween("2026-10-31 23:00:00", "2026-11-01 03:00:00")).toBe(5);
  });

  it("drops the hour clocks spring forward (Mar 8, 2026)", () => {
    expect(hoursBetween("2026-03-07 23:00:00", "2026-03-08 03:00:00")).toBe(3);
  });

  it("is unchanged on the day clocks change when the shift is after it", () => {
    expect(hoursBetween("2026-11-01 13:00:00", "2026-11-01 17:00:00")).toBe(4);
  });

  it("uses the zone it is given", () => {
    expect(hoursBetween("2026-11-01 00:00:00", "2026-11-01 04:00:00", "UTC")).toBe(4);
    expect(hoursBetween("2026-11-01 00:00:00", "2026-11-01 04:00:00", "America/New_York")).toBe(5);
  });
});

describe("instantOf / localOf", () => {
  it("round-trips ordinary times", () => {
    for (const t of ["2026-01-15 08:00:00", "2026-07-04 21:15:00", "2026-11-01 05:00:00"]) expect(localOf(instantOf(t))).toBe(t);
  });

  it("reads Central time", () => {
    expect(new Date(instantOf("2026-07-04 12:00:00")).toISOString()).toBe("2026-07-04T17:00:00.000Z");
    expect(new Date(instantOf("2026-12-04 12:00:00")).toISOString()).toBe("2026-12-04T18:00:00.000Z");
  });

  it("reads the repeated hour as its first pass", () => {
    expect(new Date(instantOf("2026-11-01 01:30:00")).toISOString()).toBe("2026-11-01T06:30:00.000Z");
  });

  it("reads a skipped time with the earlier offset", () => {
    expect(new Date(instantOf("2026-03-08 02:30:00")).toISOString()).toBe("2026-03-08T08:30:00.000Z");
  });
});

describe("addMinutes", () => {
  it("moves by real minutes", () => {
    expect(addMinutes("2026-10-17 14:00:00", -5)).toBe("2026-10-17 13:55:00");
    expect(addMinutes("2026-10-17 23:00:00", 180)).toBe("2026-10-18 02:00:00");
    // Four real hours after 11pm on Oct 31 is 2am, because 1am happens twice.
    expect(addMinutes("2026-10-31 23:00:00", 240)).toBe("2026-11-01 02:00:00");
  });
});

describe("days", () => {
  it("adds days and finds Sunday", () => {
    expect(addDays("2026-10-31", 1)).toBe("2026-11-01");
    expect(weekStart("2026-10-14")).toBe("2026-10-11");
    expect(weekStart("2026-10-11")).toBe("2026-10-11");
  });

  it("describes time in the department", () => {
    expect(timeSince("2024-08-15", "2026-10-13")).toBe("2 yrs 1 mo");
    expect(timeSince("2026-10-01", "2026-10-13")).toBe("12 days");
  });
});
