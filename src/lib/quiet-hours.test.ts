import { describe, expect, it } from "vitest";
import { inQuietHours } from "@/lib/quiet-hours";

describe("inQuietHours", () => {
  it("handles a window past midnight", () => {
    expect(inQuietHours("23:30", "23:00", "07:00")).toBe(true);
    expect(inQuietHours("03:00", "23:00", "07:00")).toBe(true);
    expect(inQuietHours("07:00", "23:00", "07:00")).toBe(false);
    expect(inQuietHours("12:00", "23:00", "07:00")).toBe(false);
  });
  it("handles a window inside one day, and no window", () => {
    expect(inQuietHours("13:00", "12:00", "14:00")).toBe(true);
    expect(inQuietHours("14:00", "12:00", "14:00")).toBe(false);
    expect(inQuietHours("13:00", null, null)).toBe(false);
    expect(inQuietHours("13:00", "12:00", "12:00")).toBe(false);
  });
});
