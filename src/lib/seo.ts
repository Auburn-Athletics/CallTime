/**
 * Search engines (Jake, 2026-10-27). The CallTime website and policy pages are built for search,
 * but stay hidden until Jake has his own domain and Auburn's IP office has answered. Turn search
 * on with SEARCH_INDEXING=1; the address listed is SITE_URL, or APP_URL when that's not set (set
 * either to the new domain, like https://calltime.app). The demo site and the signed-in app are
 * never shown in search.
 */

/** The pages search engines may list once search is on. */
export const SEARCH_PAGES = [
  "/calltime",
  "/privacy",
  "/terms",
  "/cookies",
  "/accessibility",
];

export function searchOn() {
  return process.env.SEARCH_INDEXING === "1" && process.env.DEMO_MODE !== "1";
}

/** The site's own address with no trailing slash, or null when neither SITE_URL nor APP_URL is set. */
export function siteUrl() {
  const u = (process.env.SITE_URL || process.env.APP_URL)
    ?.trim()
    .replace(/\/+$/, "");
  return u && /^https:\/\//.test(u) ? u : null;
}

/** Whether search engines may list this path. */
export function indexable(pathname: string) {
  return searchOn() && [...SEARCH_PAGES, "/calltime.html"].includes(pathname);
}
