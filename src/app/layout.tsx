import { themeScript } from "@/lib/theme";
import { accessAttrs, hasSavedAccess, parseAccess } from "@/lib/accessibility";
import type { Metadata, Viewport } from "next";
import { AccountMenu } from "@/components/account-menu";
import { Nav } from "@/components/nav";
import { adminRequests, clockOutsWaiting, hasUpcomingShifts, listPeople, openCorrectionCount, openPunch, unreadNotifications } from "@/lib/data";
import { LegalFooter } from "@/components/legal";
import { SortableTables } from "@/components/sortable-tables";
import { OfflineSaver } from "@/components/offline-saver";
import { SubmitGuard } from "@/components/submit-guard";
import { Toaster } from "@/components/toaster";
import { FormErrorLinker } from "@/components/form-error-linker";
import { LocationWatcher } from "@/components/location-watcher";
import { can, canSchedule, isAdmin, viewer } from "@/lib/permissions";
import { autoClockOutOn, getBranding, tabNames } from "@/lib/settings";
import { BackgroundImage } from "@/components/background-image";
import { readableOnWhite } from "@/lib/colors";
import { getDb } from "@/db";
import { DemoBanner } from "@/components/demo-banner";
import { TwoStepNotice } from "@/components/two-step-notice";
import { TabTips, TipsProvider } from "@/components/tab-tips";
import { DeniedNote } from "@/components/denied-note";
import { Suspense } from "react";
import { headers } from "next/headers";
import { ensureDemoData, isDemo } from "@/lib/demo";
import { nowLocal, timePrefs } from "@/lib/time";
import { features } from "@/lib/features";
import { rules } from "@/lib/rules";
import { customShowColors, showColorCss } from "@/lib/show-colors";
import { employeeTypeList } from "@/lib/employee-types";
import { payConfig } from "@/lib/pay";
import "./globals.css";

// Every page reads live schedule data.
export const dynamic = "force-dynamic";

// The browser tab and the home-screen name use the department's name when Admin settings › Customization has one.
export async function generateMetadata(): Promise<Metadata> {
  const name = (await getBranding()).departmentName ?? "CallTime";
  return {
    title: { default: name, template: `%s · ${name}` },
    description: "Scheduling for sports production crews",
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
  };
}

// The phone status bar takes the department's color from Admin settings: the
// secondary color when the top bar has one, since the two sit side by side.
export async function generateViewport(): Promise<Viewport> {
  const { navColor, topColor } = await getBranding();
  return { themeColor: topColor ?? navColor, width: "device-width", initialScale: 1, viewportFit: "cover" };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await ensureDemoData(); // the demo site starts over with fresh sample data each day
  await getDb(); // loads the Time and Language settings
  const [me, branding, tabs, nonce] = await Promise.all([
    viewer(),
    getBranding(),
    tabNames(),
    // The Content-Security-Policy's nonce for the inline scripts below (src/middleware.ts).
    headers().then((h) => h.get("x-nonce") ?? undefined),
  ]);
  const admin = isAdmin(me);
  // Releases, open shift requests and leave for the buttons in the header bar of an administrator's dashboard.
  const clockIn = features().clockIn;
  // A background picture at full strength changes the color of text that sits right on it (globals.css).
  const fullBackground = me && branding.background && !branding.background.faded ? branding.background : null;
  // Auto Clock-Out watches where someone on the clock is while CallTime is open (Admin settings › Scheduling).
  const watchLocation = !!me && clockIn && (await autoClockOutOn());
  const onTheClock = watchLocation && !!(await openPunch(me!.id));
  // Added roles (Admin settings › Roles) get the count and buttons for the jobs they may do.
  const timeClock = can(me, "timeClock");
  const shiftAsks = can(me, "requests");
  const leaveAsks = can(me, "leave") && features().leave;
  const [waitingPunches, all, pendingProfiles, unread, clockOutAsks] = await Promise.all([
    timeClock && clockIn ? clockOutsWaiting() : [],
    shiftAsks || leaveAsks ? adminRequests(nowLocal()) : null,
    admin ? listPeople({ pendingOnly: true }).then((p) => p.length) : 0,
    // The Notifications inbox's count, beside the account menu (Nov 27 list, Jake).
    me ? unreadNotifications(me.id) : 0,
    timeClock && clockIn ? openCorrectionCount() : 0,
  ]);
  // Schedulers and administrators who work shifts too get My Schedule, with Release and Swap (Jake, 2026-11-26).
  const myShifts = !!me && me.role !== "employee" && (await hasUpcomingShifts(me.id, nowLocal().slice(0, 10)));
  const waiting = waitingPunches.length;
  // Everything waiting on an administrator in one Requests menu (walkthrough, 2026-11-13): time sheets and new
  // profiles too, each a link to where it's approved. The Time Clock tab no longer has its own count, so the same
  // time sheets aren't counted twice (review, Jake 2026-11-26); someone who may approve time sheets but not shift or
  // leave requests still gets the Requests menu for them. The time sheets link starts at the oldest one waiting.
  const oldest = waitingPunches.reduce((d, p) => (p.clockIn.slice(0, 10) < d ? p.clockIn.slice(0, 10) : d), nowLocal().slice(0, 10));
  const timeSheetsHref = `/time-clock/manage?status=unapproved&from=${oldest}`;
  const requestLinks = [
    ...(waiting ? [{ label: "Time Sheets to Approve", count: waiting, href: timeSheetsHref }] : []),
    ...(clockOutAsks ? [{ label: "Clock-Out Requests", count: clockOutAsks, href: "/time-clock/requests" }] : []),
    ...(pendingProfiles ? [{ label: "New Profiles", count: pendingProfiles, href: "/staff?list=pending" }] : []),
  ];
  // Anyone but an administrator sees only the releases, pickups and swaps in the show types and positions they schedule.
  const mine = (a: { showTypeId: number | null; positionId: number }) => shiftAsks && canSchedule(me, a.showTypeId, a.positionId);
  const requests =
    all && !admin
      ? {
          ...all,
          releases: all.releases.filter(mine),
          open: all.open.filter(mine),
          swaps: all.swaps.filter((s) => mine(s.from) && mine(s.to)),
          leave: leaveAsks ? all.leave : [],
        }
      : (all ?? (requestLinks.length ? { releases: [], open: [], swaps: [], leave: [] } : null));
  const requestKinds = { shifts: shiftAsks, leave: leaveAsks };
  // Their own Text Size, High Contrast, Reduced Motion and timer choices (Accessibility Settings, Dec 7 list, Jake).
  const access = parseAccess(me?.a11yPrefs);
  return (
    <html
      lang="en"
      style={brandVars(branding)}
      data-bg={fullBackground ? "full" : undefined}
      {...(me ? accessAttrs(access) : {})}
      suppressHydrationWarning
    >
      <head>
        {/* Dark mode (Profile › Appearance), set before anything is drawn so pages don't flash white. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript(me && hasSavedAccess(me.a11yPrefs) ? access.theme : null) }} />
        {/* The browser formats dates and times the same way the server did (Admin settings › Time and Language). */}
        {fullBackground?.fit === "fill" && (
          // The text color worked out for this picture last time, before anything is drawn.
          <script
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: `try{var t=localStorage.getItem(${JSON.stringify(`bgTone:${fullBackground.url}`)});if(t)document.documentElement.dataset.bgTone=t}catch(e){}`,
            }}
          />
        )}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `globalThis.__TIME_PREFS=${json(timePrefs())};globalThis.__FEATURES=${json(features())};globalThis.__DEMO=${isDemo()};globalThis.__EMPLOYEE_TYPES=${json(employeeTypeList())};globalThis.__PAY=${json(payConfig())};globalThis.__RULES=${json(rules())}`,
          }}
        />
        {/* Show types with a custom color (only "#rrggbb" values reach here). */}
        {customShowColors().length > 0 && <style dangerouslySetInnerHTML={{ __html: showColorCss(customShowColors()) }} />}
      </head>
      <body>
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-white px-4 py-2 font-medium text-brand shadow-lg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to main content
        </a>
        {isDemo() && <DemoBanner admin={admin} signedIn={!!me} />}
        {me && branding.background && <BackgroundImage {...branding.background} />}
        {watchLocation && <LocationWatcher active={onTheClock} consented={!!me!.locationConsentAt} />}
        {me && <OfflineSaver />}
        <SubmitGuard />
        <FormErrorLinker />
        <Toaster />
        <div className="md:flex md:min-h-screen">
          <Nav
            me={me && { role: me.role, scheduleToken: me.scheduleToken, powers: [...me.powers], myShifts }}
            branding={branding}
            names={tabs}
            hidden={[
              ...(clockIn ? [] : ["/time-clock"]),
              ...(features().leave ? [] : ["/leave"]),
              ...(features().availability ? [] : ["/availability"]),
            ]}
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
              departmentName={branding.departmentName}
              navColor={branding.navColor}
              navText={branding.navText}
              topColor={branding.topColor}
              topText={branding.topText}
              requests={requests}
              requestKinds={requestKinds}
              requestLinks={requestLinks}
              unread={unread}
            />
            <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 pb-28 outline-none md:px-8 md:pb-8">
              {me ? (
                <TipsProvider role={me.role} token={me.scheduleToken} hidden={!!me.tipsHiddenAt}>
                  <Suspense>
                    <DeniedNote />
                  </Suspense>
                  {me.twoStep && <TwoStepNotice state={me.twoStep.state} startsOn={me.twoStep.startsOn} />}
                  <TabTips />
                  {children}
                </TipsProvider>
              ) : (
                children
              )}
            </main>
            <LegalFooter />
            <SortableTables />
          </div>
        </div>
      </body>
    </html>
  );
}

/** JSON for an inline script: names the department typed can't close the script tag. */
const json = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * Buttons, links and selected tabs take the department's colors from Admin
 * settings on every screen, phones and the sign-in page included (Jake,
 * 2026-10-15): the header color as the main color, the secondary color (when
 * set) as the highlight. Each is darkened only as far as white text needs
 * to meet WCAG AA (4.5:1); the highlight a bit more, since it's also text on light gray.
 */
function brandVars({ navColor, topColor }: { navColor: string; topColor: string | null }) {
  const brand = readableOnWhite(navColor);
  return {
    "--color-brand": brand,
    "--color-brand-light": `color-mix(in srgb, ${brand} 10%, white)`,
    ...(topColor ? { "--color-accent": readableOnWhite(topColor, 5) } : {}),
  } as React.CSSProperties;
}
