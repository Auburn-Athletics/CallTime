import { describe, expect, it } from "vitest";
import { forgotClockOut } from "@/lib/clock";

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
