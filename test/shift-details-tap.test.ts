import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Shift Details in one tap (review, Jake 2026-11-26): it sits beside Swap, not inside the More button.
describe("Shift Details button", () => {
  it.each(["src/app/page.tsx", "src/app/my/[token]/page.tsx"])("isn't inside More on %s", (file) => {
    const src = readFileSync(file, "utf8");
    for (const more of src.match(/<ShiftMore>[\s\S]*?<\/ShiftMore>/g) ?? []) expect(more).not.toContain("<ShiftDetails");
    expect(src).toMatch(/<ShiftDetails[^\n]*\n(\s*\{(?:checklistOf|glanceOf)\(s\)\}\n)*\s*<ShiftMore>/);
  });
});
