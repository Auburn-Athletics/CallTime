import { describe, expect, it } from "vitest";
import { missingKronosId, needsKronosId } from "@/app/payroll/pay-period/totals";

// Only students have a Banner ID; TES, PSC and full-time staff never count as missing (Jake, 2026-11-18).
describe("missing Kronos ID", () => {
  const none = { employeeTypeId: null, bannerId: null, employeeId: null };
  it("flags a student with no ID", () => {
    expect(needsKronosId({ type: "student" })).toBe(true);
    expect(missingKronosId({ ...none, type: "student" })).toBe(true);
    expect(missingKronosId({ ...none, type: "student", bannerId: "123456789" })).toBe(false);
  });
  it("never flags TES, PSC or full-time staff", () => {
    for (const type of ["tes", "psc", "full_time"] as const) {
      expect(needsKronosId({ type })).toBe(false);
      expect(missingKronosId({ ...none, type })).toBe(false);
    }
  });
});
