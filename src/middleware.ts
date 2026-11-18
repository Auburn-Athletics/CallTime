import { NextResponse, type NextRequest } from "next/server";
import { indexable, siteUrl } from "@/lib/seo";
import { LINK_COOKIE, readSessionToken, SESSION_COOKIE } from "@/lib/session-token";

// Pages anyone can open: signing in, new-hire sign-up, a crew member's private
// My schedule link, and profile pictures those pages show.
// /tour.html is the screenshot tour Jake sends co-workers (made-up test data), open to anyone with the link.
// /phone-view (demo site only) frames the app at phone size; the pages inside still need a sign-in.
// The policy pages, and the website's self-hosted fonts, are open to anyone.
// The status page and health check are open; the offline call sheet's data checks the session or My schedule link itself.
// /calltime is the CallTime website for prospects, and /api/demo-request its Request a Demo form.
const PUBLIC = [
  /^\/sign-in/,
  /^\/(privacy|terms|cookies|accessibility)$/,
  /^\/fonts\//,
  // The website's screenshots (2026-10-27), served as files so the page opens fast.
  /^\/site\//,
  /^\/tour\.html$/,
  /^\/calltime(\.html)?$/,
  /^\/api\/demo-request$/,
  // Error reports from the error pages, which can show before anyone signs in.
  /^\/api\/client-error$/,
  /^\/phone-view$/,
  // The check link on a Work History PDF (src/lib/work-history.ts); it checks its own signature.
  /^\/verify\/[\w-]+$/,
  /^\/join(\/|$)/,
  /^\/my\//,
  // Photos check for themselves: a signed-in person, or a My schedule link opened on this browser.
  /^\/people\/\d+\/photo$/,
  /^\/brand\/(logo|background)$/,
  /^\/sw\.js$/,
  /^\/offline\.html$/,
  /^\/status$/,
  /^\/api\/health$/,
  /^\/api\/call-sheet$/,
  /^\/api\/cron\//,
  // Sign in with Microsoft and its return address (src/lib/microsoft.ts).
  /^\/api\/auth\/microsoft(\/callback)?$/,
  /^\/manifest\.webmanifest$/,
  // Search engine files (src/lib/seo.ts); they say "hidden" until search is turned on.
  /^\/(robots\.txt|sitemap\.xml|llms\.txt)$/,
  /^\/(icon|apple-icon)/,
  /^\/favicon\.ico$/,
];

/**
 * Search engines skip every page but the website and policy pages, and those too until search is
 * turned on (src/lib/seo.ts, 2026-10-27). The website names its own domain as the one to list.
 */
function searchTags(res: NextResponse, pathname: string) {
  if (!indexable(pathname)) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  else if (siteUrl()) res.headers.set("Link", `<${siteUrl()}${pathname === "/calltime.html" ? "/calltime" : pathname}>; rel="canonical"`);
  return res;
}

/** Everything else needs a signed-in staff member. */
export function middleware(req: NextRequest) {
  return searchTags(gate(req), req.nextUrl.pathname);
}

function gate(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((p) => p.test(pathname))) {
    const res = NextResponse.next();
    // A My schedule link remembers itself, so its crew photos show without signing in.
    const link = /^\/my\/([0-9a-f]{32})(\/|$)/.exec(pathname)?.[1];
    if (link && req.cookies.get(LINK_COOKIE)?.value !== link)
      res.cookies.set(LINK_COOKIE, link, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: req.nextUrl.protocol === "https:",
        maxAge: 30 * 86_400,
      });
    return res;
  }
  if (readSessionToken(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  if (req.method !== "GET" && req.method !== "HEAD") return new NextResponse("Sign in first.", { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!_next/static|_next/image).*)"],
};
