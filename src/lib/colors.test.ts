import { describe, expect, it } from "vitest";
import { contrastWithWhite, readableOnWhite, textOn } from "@/lib/colors";

const contrast = (a: string, b: string) => {
  const l = (h: string) =>
    [1, 3, 5]
      .map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [l(a), l(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe("readable colors (WCAG AA)", () => {
  it("picks whichever text color reads better, so orange gets dark text", () => {
    for (const bg of ["#13294b", "#dd550c", "#e86100", "#facc15", "#ffffff", "#0369a1", "#15803d"]) {
      expect(contrast(textOn(bg), bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(textOn("#e86100")).toBe("#0f172a");
    expect(textOn("#13294b")).toBe("#ffffff");
  });

  it("darkens a department color until white text on it passes 4.5:1", () => {
    for (const c of ["#e86100", "#facc15", "#ffffff", "#16a37a"]) expect(contrastWithWhite(readableOnWhite(c))).toBeGreaterThanOrEqual(4.5);
  });
});
