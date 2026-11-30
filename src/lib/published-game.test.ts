import { describe, expect, it } from "vitest";

const { isPublishedGame } = await import("./data/catalog");

describe("isPublishedGame", () => {
  it("is a draft until one of its shifts is published", () => {
    expect(isPublishedGame({ shifts: [] })).toBe(false);
    expect(isPublishedGame({ shifts: [{ publishedAt: null }, { publishedAt: null }] as never })).toBe(false);
    expect(isPublishedGame({ shifts: [{ publishedAt: null }, { publishedAt: "2026-11-30 10:00:00" }] as never })).toBe(true);
  });
});
