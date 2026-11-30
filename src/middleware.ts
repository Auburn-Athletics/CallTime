import { NextResponse, type NextRequest } from "next/server";
import { indexable, siteUrl } from "@/lib/seo";
import { LINK_COOKIE, needsRefresh, readSession, refreshSessionToken, secondsLeft, secureCookies, SESSION_COOKIE } from "@/lib/session-token";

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
  // Synced calendar feeds (src/lib/calendar-feed.ts): calendar apps fetch them without signing in; the token is the key.
  /^\/calendar\/[0-9a-f]{32}\.ics$/,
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

// Pages served as plain files (and the demo's phone frame) carry their own small inline scripts with no nonce.
const INLINE_SCRIPT_PAGES = [/^\/(calltime|tour|offline)\.html$/, /^\/calltime$/, /^\/phone-view$/];

/**
 * Content Security Policy (security review, 2026-11-18): scripts only from this site, and only those carrying
 * this response's nonce (Next.js adds it to its own; layout.tsx to the inline ones), so injected HTML can't run
 * script. Pictures may come from anywhere over HTTPS (team logos, Slack avatars); everything else from here.
 * Other websites still can't frame CallTime (frame-ancestors, 2026-10-22).
 */
export function contentSecurityPolicy(nonce: string | null, dev = process.env.NODE_ENV === "development") {
  const scripts = nonce ? `'self' 'nonce-${nonce}' 'strict-dynamic'` : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join("; ");
}

/** Everything else needs a signed-in staff member. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const nonce = INLINE_SCRIPT_PAGES.some((p) => p.test(pathname)) ? null : Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = contentSecurityPolicy(nonce);
  // Next.js reads the nonce from the request's policy for its own scripts; layout.tsx reads x-nonce.
  const headers = new Headers(req.headers);
  if (nonce) headers.set("x-nonce", nonce);
  // The No Access page names the page someone tried to open (src/lib/permissions.ts).
  headers.set("x-pathname", pathname);
  headers.set("Content-Security-Policy", csp);
  const res = searchTags(
    gate(req, () => NextResponse.next({ request: { headers } })),
    pathname,
  );
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

function gate(req: NextRequest, pass: () => NextResponse) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC.some((p) => p.test(pathname))) {
    const res = pass();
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
  const session = readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    const res = pass();
    // A sign-in stops working after IDLE_DAYS unused, so using it moves its last-used time up (once a day).
    // Only the signature and times are checked here; currentPerson() checks the person and their session version.
    if (needsRefresh(session))
      res.cookies.set(SESSION_COOKIE, refreshSessionToken(session), {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: secureCookies(),
        maxAge: secondsLeft(session),
      });
    return res;
  }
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
