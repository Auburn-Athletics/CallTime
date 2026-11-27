import { describe, expect, it } from "vitest";
import { someoneElsesLink } from "@/components/nav";

// Signed-in crew open My Schedule, Leave and Availability at plain addresses, so the private
// My schedule link stays out of the address bar (Jake, 2026-11-26).
describe("someoneElsesLink", () => {
  it("treats the plain addresses and your own link as yours", () => {
    for (const p of ["/my", "/my/leave", "/my/availability", "/my/abc123", "/my/abc123/leave", "/"])
      expect(someoneElsesLink(p, "abc123")).toBe(false);
  });
  it("hides the tabs on another person's link", () => {
    expect(someoneElsesLink("/my/zzz999", "abc123")).toBe(true);
    expect(someoneElsesLink("/my/zzz999/availability", "abc123")).toBe(true);
    expect(someoneElsesLink("/my/zzz999", undefined)).toBe(true);
  });
});
