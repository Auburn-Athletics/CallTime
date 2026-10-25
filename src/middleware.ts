import { NextResponse, type NextRequest } from "next/server";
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
  /^\/tour\.html$/,
  /^\/calltime(\.html)?$/,
  /^\/api\/demo-request$/,
  // Error reports from the error pages, which can show before anyone signs in.
  /^\/api\/client-error$/,
  /^\/phone-view$/,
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
  /^\/manifest\.webmanifest$/,
  /^\/(icon|apple-icon)/,
  /^\/favicon\.ico$/,
];

/** Everything else needs a signed-in staff member. */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((p) => p.test(pathname))) {
    const res = NextResponse.next();
    // A My schedule link remembers itself, so its crew photos show without signing in.
    const link = /^\/my\/([0-9a-f]{32})(\/|$)/.exec(pathname)?.[1];
    if (link && req.cookies.get(LINK_COOKIE)?.value !== link)
      res.cookies.set(LINK_COOKIE, link, { path: "/", httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", maxAge: 30 * 86_400 });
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
