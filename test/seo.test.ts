import { afterEach, describe, expect, it, vi } from "vitest";
import { indexable, searchOn, siteUrl } from "@/lib/seo";

afterEach(() => vi.unstubAllEnvs());

describe("search engine switch", () => {
  it("keeps everything hidden until SEARCH_INDEXING is 1", () => {
    vi.stubEnv("SEARCH_INDEXING", "");
    expect(searchOn()).toBe(false);
    expect(indexable("/calltime")).toBe(false);
  });

  it("lists only the website and policy pages once it's on", () => {
    vi.stubEnv("SEARCH_INDEXING", "1");
    vi.stubEnv("DEMO_MODE", "");
    expect(indexable("/calltime")).toBe(true);
    expect(indexable("/privacy")).toBe(true);
    expect(indexable("/")).toBe(false);
    expect(indexable("/schedule")).toBe(false);
    expect(indexable("/my/abc")).toBe(false);
  });

  it("never lists the demo site", () => {
    vi.stubEnv("SEARCH_INDEXING", "1");
    vi.stubEnv("DEMO_MODE", "1");
    expect(searchOn()).toBe(false);
  });

  it("uses SITE_URL, else APP_URL, and only https addresses", () => {
    vi.stubEnv("SITE_URL", "https://calltime.app/");
    expect(siteUrl()).toBe("https://calltime.app");
    vi.stubEnv("SITE_URL", "");
    vi.stubEnv("APP_URL", "https://example.vercel.app");
    expect(siteUrl()).toBe("https://example.vercel.app");
    vi.stubEnv("APP_URL", "http://localhost:3000");
    expect(siteUrl()).toBeNull();
  });
});
