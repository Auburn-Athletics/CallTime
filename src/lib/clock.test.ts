import { describe, expect, it } from "vitest";
import { endBreakAt, forgotClockOut, workedHours } from "@/lib/clock";

describe("forgotClockOut", () => {
  const punch = { clockIn: "2026-10-17 16:55:00", clockOut: null, shiftEnd: "2026-10-17 21:00:00" };
  it("waits half an hour past the shift's end", () => {
    expect(forgotClockOut(punch, "2026-10-17 21:29:00")).toBe(false);
    expect(forgotClockOut(punch, "2026-10-17 21:30:00")).toBe(true);
  });
  it("gives clock-ins with no shift twelve hours", () => {
    const office = { ...punch, shiftEnd: null };
    expect(forgotClockOut(office, "2026-10-18 04:54:00")).toBe(false);
    expect(forgotClockOut(office, "2026-10-18 04:55:00")).toBe(true);
  });
  it("never flags a finished clock-in", () => {
    expect(forgotClockOut({ ...punch, clockOut: "2026-10-17 21:05:00" }, "2026-10-19 00:00:00")).toBe(false);
  });
});

describe("breaks", () => {
  const p = { clockIn: "2026-10-17 16:00:00", clockOut: null as string | null, breakSeconds: 600, breakStartedAt: null as string | null };
  it("takes finished breaks out of the time worked", () => {
    expect(workedHours({ ...p, clockOut: "2026-10-17 20:00:00" }, "2026-10-18 00:00:00")).toBeCloseTo(4 - 10 / 60);
  });
  it("stops counting during a break going on now", () => {
    const onBreak = { ...p, breakStartedAt: "2026-10-17 18:00:00" };
    expect(workedHours(onBreak, "2026-10-17 18:30:00")).toBeCloseTo(2 - 10 / 60);
    expect(workedHours(onBreak, "2026-10-17 19:00:00")).toBeCloseTo(2 - 10 / 60);
  });
  it("adds a finished break to the total", () => {
    expect(endBreakAt({ ...p, breakStartedAt: "2026-10-17 18:00:00" }, "2026-10-17 18:15:00")).toEqual({ breakSeconds: 1500, breakStartedAt: null });
  });
});
