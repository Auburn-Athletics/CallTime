import type { MetadataRoute } from "next";
import { POLICIES_UPDATED } from "@/lib/legal";
import { SEARCH_PAGES, searchOn, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** sitemap.xml: the website and policy pages, once search is on and the domain is set. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  if (!searchOn() || !base) return [];
  return SEARCH_PAGES.map((p) => ({
    url: `${base}${p}`,
    lastModified: p === "/calltime" ? undefined : new Date(POLICIES_UPDATED),
    priority: p === "/calltime" ? 1 : 0.3,
  }));
}
