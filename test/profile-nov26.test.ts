import { describe, expect, it } from "vitest";

// Profile changes from the fresh-eyes review (Jake, 2026-11-26).
describe("expected graduation terms", () => {
  it("start at the current term, not last year", async () => {
    const { graduationTerms } = await import("@/lib/people");
    const terms = graduationTerms("2026-11-26");
    expect(terms[0]).toEqual({ value: "2026-12", label: "Fall 2026" });
    expect(terms.some((t) => t.value < "2026-11")).toBe(false);
    expect(graduationTerms("2027-01-10")[0].label).toBe("Spring 2027");
  });
});
