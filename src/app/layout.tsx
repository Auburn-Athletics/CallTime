import type { Metadata, Viewport } from "next";
import { AccountMenu } from "@/components/account-menu";
import { Nav } from "@/components/nav";
import { adminRequests, clockOutsWaiting, openPunch } from "@/lib/data";
import { LocationWatcher } from "@/components/location-watcher";
import { isAdmin, viewer } from "@/lib/permissions";
import { autoClockOutOn, getBranding, type Background } from "@/lib/settings";
import { readableOnWhite } from "@/lib/colors";
import { getDb } from "@/db";
import { DemoBanner } from "@/components/demo-banner";
import { ensureDemoData, isDemo } from "@/lib/demo";
import { nowLocal, timePrefs } from "@/lib/time";
import { features } from "@/lib/features";
import "./globals.css";

// Every page reads live schedule data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "CallTime", template: "%s · CallTime" },
  description: "Scheduling for sports production crews",
  appleWebApp: { capable: true, title: "CallTime", statusBarStyle: "default" },
};

// The phone status bar takes the department's color from Admin settings: the
// secondary color when the top bar has one, since the two sit side by side.
export async function generateViewport(): Promise<Viewport> {
  const { navColor, topColor } = await getBranding();
  return { themeColor: topColor ?? navColor, width: "device-width", initialScale: 1, viewportFit: "cover" };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await ensureDemoData(); // the demo site starts over with fresh sample data each day
  await getDb(); // loads the Time and Language settings
  const [me, branding] = await Promise.all([viewer(), getBranding()]);
  // Clock-outs waiting for approval show as a count on the Time Clock tab (administrators only).
  const admin = isAdmin(me);
  // Releases, open shift requests and leave for the buttons in the header bar of an administrator's dashboard.
  const clockIn = features().clockIn;
  // Auto Clock-Out watches where someone on the clock is while CallTime is open (Admin settings › Scheduling).
  const watchLocation = !!me && clockIn && (await autoClockOutOn());
  const onTheClock = watchLocation && !!(await openPunch(me!.id));
  const [waiting, requests] = admin
    ? await Promise.all([clockIn ? clockOutsWaiting().then((w) => w.length) : 0, adminRequests(nowLocal())])
    : [0, null];
  return (
    <html lang="en" style={brandVars(branding)}>
      <head>
        {/* The browser formats dates and times the same way the server did (Admin settings › Time and Language). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `globalThis.__TIME_PREFS=${JSON.stringify(timePrefs())};globalThis.__FEATURES=${JSON.stringify(features())}`,
          }}
        />
      </head>
      <body>
        {isDemo() && <DemoBanner admin={admin} signedIn={!!me} />}
        {me && branding.background && <BackgroundImage {...branding.background} />}
        {watchLocation && <LocationWatcher active={onTheClock} />}
        <div className="md:flex md:min-h-screen">
          <Nav
            me={me && { role: me.role, scheduleToken: me.scheduleToken }}
            branding={branding}
            badges={{ "/time-clock": waiting }}
            hidden={clockIn ? [] : ["/time-clock"]}
          />
          <div className="min-w-0 flex-1">
            <AccountMenu
              me={
                me && {
                  id: me.id,
                  firstName: me.firstName,
                  lastName: me.lastName,
                  photoVersion: me.photoVersion,
                  role: me.role,
                  scheduleToken: me.scheduleToken,
                }
              }
              logoUrl={branding.logoUrl}
              navColor={branding.navColor}
              navText={branding.navText}
              topColor={branding.topColor}
              topText={branding.topText}
              requests={requests}
            />
            <main className="mx-auto w-full max-w-6xl px-4 pb-28 md:px-8 md:pb-10">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}

/**
 * The picture or logo from Admin settings › Customization, behind everything on
 * signed-in pages. Faded to 12% unless fading is turned off, so it never fights the page.
 */
function BackgroundImage({ url, faded, fit }: Background) {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center print:hidden"
      style={{ opacity: faded ? 0.12 : 1 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="" className={fit === "fill" ? "h-full w-full object-cover" : "max-h-[60vh] w-[min(70vw,36rem)] object-contain md:ml-56"} />
    </div>
  );
}

/**
 * Buttons, links and selected tabs take the department's colors from Admin
 * settings on every screen, phones and the sign-in page included (Jake,
 * 2026-10-15): the header color as the main color, the secondary color (when
 * set) as the highlight. Each is darkened only as far as white text needs.
 */
function brandVars({ navColor, topColor }: { navColor: string; topColor: string | null }) {
  const brand = readableOnWhite(navColor);
  return {
    "--color-brand": brand,
    "--color-brand-light": `color-mix(in srgb, ${brand} 10%, white)`,
    ...(topColor ? { "--color-accent": readableOnWhite(topColor, 3) } : {}),
  } as React.CSSProperties;
}
