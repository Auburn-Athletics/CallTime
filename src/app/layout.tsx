import type { Metadata, Viewport } from "next";
import { AccountMenu } from "@/components/account-menu";
import { Nav } from "@/components/nav";
import { clockOutsWaiting } from "@/lib/data";
import { isAdmin, viewer } from "@/lib/permissions";
import { getBranding } from "@/lib/settings";
import { readableOnWhite } from "@/lib/colors";
import { getDb } from "@/db";
import { timePrefs } from "@/lib/time";
import "./globals.css";

// Every page reads live schedule data.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Crew Scheduler", template: "%s · Crew Scheduler" },
  description: "Scheduling for sports production crews",
  appleWebApp: { capable: true, title: "Crew", statusBarStyle: "default" },
};

// The phone status bar takes the department's color from Admin settings: the
// secondary color when the top bar has one, since the two sit side by side.
export async function generateViewport(): Promise<Viewport> {
  const { navColor, topColor } = await getBranding();
  return { themeColor: topColor ?? navColor, width: "device-width", initialScale: 1, viewportFit: "cover" };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await getDb(); // loads the Time and Language settings
  const [me, branding] = await Promise.all([viewer(), getBranding()]);
  // Clock-outs waiting for approval show as a count on the Time Clock tab (administrators only).
  const waiting = isAdmin(me) ? (await clockOutsWaiting()).length : 0;
  return (
    <html lang="en" style={brandVars(branding)}>
      <head>
        {/* The browser formats dates and times the same way the server did (Admin settings › Time and Language). */}
        <script dangerouslySetInnerHTML={{ __html: `globalThis.__TIME_PREFS=${JSON.stringify(timePrefs())}` }} />
      </head>
      <body>
        <div className="md:flex md:min-h-screen">
          <Nav me={me && { role: me.role, scheduleToken: me.scheduleToken }} branding={branding} badges={{ "/time-clock": waiting }} />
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
            />
            <main className="mx-auto w-full max-w-6xl px-4 pb-28 md:px-8 md:pb-10">{children}</main>
          </div>
        </div>
      </body>
    </html>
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
