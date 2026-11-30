import { describe, expect, it } from "vitest";

const { limitsOffOn, personLimit, DEFAULT_WEEKLY_LIMITS } = await import("./settings");
const { clocksIn } = await import("./employee-types");

describe("hour limits off on some dates", () => {
  const limits = { ...DEFAULT_WEEKLY_LIMITS, off: [{ from: "2026-12-14", to: "2027-01-10" }] };
  it("covers the days in a range, both ends included", () => {
    expect(limitsOffOn(limits, "2026-12-14")).toBe(true);
    expect(limitsOffOn(limits, "2027-01-10")).toBe(true);
    expect(limitsOffOn(limits, "2026-12-13")).toBe(false);
  });
  it("lifts even a person's own limit on those days only", () => {
    const student = { type: "student" as const, weeklyHourLimit: 10 };
    expect(personLimit(student, limits, "2026-12-20")).toBeNull();
    expect(personLimit(student, limits, "2026-11-20")).toBe(10);
  });
});

describe("clocksIn", () => {
  it("is false for full-time staff only", () => {
    expect(clocksIn("full_time")).toBe(false);
    expect(["student", "tes", "psc"].every(clocksIn)).toBe(true);
  });
});
