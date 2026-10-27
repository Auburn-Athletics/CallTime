import type { MetadataRoute } from "next";
import { SEARCH_PAGES, searchOn, siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** robots.txt: everything hidden until search is turned on; then the website, policies and llms.txt, AI crawlers included. */
export default function robots(): MetadataRoute.Robots {
  if (!searchOn()) return { rules: { userAgent: "*", disallow: "/" } };
  const base = siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: [...SEARCH_PAGES, "/llms.txt"],
      disallow: "/",
    },
    ...(base ? { sitemap: `${base}/sitemap.xml` } : {}),
  };
}
