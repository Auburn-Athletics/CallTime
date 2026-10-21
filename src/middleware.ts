import { NextResponse, type NextRequest } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "@/lib/session-token";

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
  /^\/phone-view$/,
  /^\/join(\/|$)/,
  /^\/my\//,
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
  if (PUBLIC.some((p) => p.test(pathname))) return NextResponse.next();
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
