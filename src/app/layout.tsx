import type { Metadata, Viewport } from "next";
import { AccountMenu } from "@/components/account-menu";
import { Nav } from "@/components/nav";
import { clockOutsWaiting } from "@/lib/data";
import { atLeast, canSchedule, viewer } from "@/lib/permissions";
import { getBranding } from "@/lib/settings";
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
  const [me, branding] = await Promise.all([viewer(), getBranding()]);
  // Clock-outs waiting for this person to approve show as a count on the Time Clock tab.
  const waiting = atLeast(me, "scheduler")
    ? (await clockOutsWaiting()).filter((p) => canSchedule(me, p.showTypeId ?? p.eventShowType, p.positionId ?? p.shiftPosition)).length
    : 0;
  return (
    <html lang="en">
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
