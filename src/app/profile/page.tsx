import Link from "next/link";
import { rules } from "@/lib/rules";
import { typeLabel } from "@/lib/employee-types";
import { redirect } from "next/navigation";
import { saveLocationConsent, updateMyProfile } from "@/app/actions";
import { features } from "@/lib/features";
import { autoClockOutOn } from "@/lib/settings";
import { ProfileFields } from "@/components/person-form";
import { Avatar } from "@/components/ui";
import { NotificationSettings } from "@/components/notification-settings";
import { notifyPrefs } from "@/lib/notify";
import { vapidKeys } from "@/lib/push";
import { currentPerson } from "@/lib/session";
import { getPerson, SCHEDULE_LINK_DAYS, workHistoryFor } from "@/lib/data";
import { WorkHistorySection } from "@/components/work-history";
import { addDays, formatDay, today } from "@/lib/time";
import { headers } from "next/headers";
import { profileData, ShiftSections } from "@/app/staff/[id]/profile-parts";
import { ConfirmEmailChange, SignInSettings } from "@/components/sign-in-security";
import { pendingEmailChange } from "@/lib/sign-in-codes";
import { EMAIL_TAKEN } from "@/lib/auth-rules";
import { AccessibilitySettings } from "@/components/accessibility-settings";
import { parseAccess } from "@/lib/accessibility";
import { ShowTipsAgain } from "@/components/tab-tips";
import { effectiveSignInMethod, signInMethods } from "@/lib/auth";
import { PersonCertifications } from "@/components/certifications";
import { Badges } from "@/components/achievements";
import { QuietHoursForm } from "@/components/quiet-hours";
import { achievementsOf } from "@/lib/achievements";
import { certsOfPerson, missingCertsOf } from "@/lib/certifications";
import { seasonStats } from "@/lib/season-stats";
import { SeasonStatsCard } from "@/components/season-stats";
import { nowLocal } from "@/lib/time";
import { calendarFeedPath, calendarToken } from "@/lib/calendar-feed";
import { CalendarFeedCard } from "@/components/calendar-feed";
import { ProfileTabs } from "@/components/profile-tabs";
import { seesEarned } from "@/lib/earned";

export const metadata = { title: "My profile" };

/** The signed-in person's own page: what they gave at sign-up, and their photo. */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; email?: string; code?: string; tab?: string }>;
}) {
  const me = await currentPerson();
  if (!me) redirect("/sign-in?next=/profile");
  const { saved, email, code, tab } = await searchParams;
  // A new email waits for the code sent to it (security review, 2026-11-18).
  const newEmail = email === "sent" ? await pendingEmailChange(me.id) : null;
  const day = today();
  const person = (await getPerson(me.id))!;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const linkUntil = addDays(me.scheduleTokenCreatedAt.slice(0, 10), SCHEDULE_LINK_DAYS);
  const [prefs, { publicKey }, data, signIn, certs, missingCerts, earned, season, calToken, pastWork] = await Promise.all([
    notifyPrefs(me.id),
    vapidKeys(),
    profileData(person, day),
    signInMethods(me.id),
    certsOfPerson(me.id),
    missingCertsOf(me.id),
    achievementsOf(me.id),
    seasonStats(me.id, nowLocal()),
    calendarToken(person),
    workHistoryFor(me.id),
  ]);

  return (
    <>
      <header className="mb-6 overflow-hidden rounded-xl bg-brand text-white shadow-sm">
        <div className="flex flex-wrap items-center gap-4 p-4 sm:p-6">
          <div className="rounded-full ring-4 ring-white/20">
            <Avatar person={me} size={72} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="page-title-plain">
              {me.lastName}, {me.firstName}
            </h1>
            <p className="mt-1 text-sm text-white/80">{typeLabel(me.type, me.employeeTypeId)}</p>
          </div>
          <Link href="/my" className="rounded-lg bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25">
            My Schedule
          </Link>
          {seesEarned(me) && (
            <Link href="/earned" className="rounded-lg bg-white/15 px-3 py-2 text-sm font-medium hover:bg-white/25">
              What I&rsquo;ve Earned
            </Link>
          )}
        </div>
      </header>

      {saved && (
        <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
          Your profile is saved.
        </p>
      )}
      <div id="email" className="scroll-mt-4">
        {newEmail && (
          <div className="mb-4">
            <ConfirmEmailChange newEmail={newEmail} testCode={code && /^\d{6}$/.test(code) ? code : undefined} />
          </div>
        )}
        {(email === "taken" || email === "busy" || email === "failed") && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
            {email === "taken"
              ? `${EMAIL_TAKEN} Nothing was saved.`
              : email === "busy"
                ? "Too many codes asked for. Your email wasn't changed: wait a few minutes, then save it again."
                : "The code couldn't be emailed to that address, so your email wasn't changed. Check it and try again."}
          </p>
        )}
      </div>
      <ProfileTabs
        initial={tab}
        tabs={[
          {
            key: "about",
            label: "About Me",
            content: (
              <div className="grid gap-6 lg:grid-cols-5">
                <div className="min-w-0 lg:col-span-3">
                  <form action={updateMyProfile} className="card space-y-6 p-4 sm:p-6">
                    <h2 className="font-semibold">My information</h2>
                    <ProfileFields
                      person={me}
                      locked={me.role !== "admin"}
                      own
                      photoUrl={me.photoVersion ? `/people/${me.id}/photo?v=${encodeURIComponent(me.photoVersion)}` : null}
                    />
                    <button className="btn-primary">Save</button>
                  </form>
                </div>
                <div className="min-w-0 space-y-6 lg:col-span-2">
                  <section id="appearance" className="card scroll-mt-4 p-4 sm:p-6">
                    <h2 className="font-semibold">Accessibility Settings</h2>
                    <p className="mb-3 text-sm text-slate-600">Text size, contrast, dark mode, motion and timers. They follow you to every device.</p>
                    <AccessibilitySettings initial={parseAccess(me.a11yPrefs)} />
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                      <p className="text-sm text-slate-500">
                        Tips show once, on the first tab you open. The ? beside each page title opens that tab&apos;s tips any time.
                      </p>
                      <ShowTipsAgain />
                    </div>
                  </section>
                </div>
              </div>
            ),
          },
          {
            key: "notifications",
            label: "Notifications",
            short: "Alerts",
            content: (
              <div className="grid gap-6 lg:grid-cols-5">
                <div className="min-w-0 lg:col-span-3">
                  <section id="notifications" className="card scroll-mt-4 p-4 sm:p-6">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="font-semibold">Notifications</h2>
                      <Link
                        href="/welcome?next=/profile%23notifications"
                        className="text-sm font-medium whitespace-nowrap text-brand hover:underline"
                      >
                        Setup Guide
                      </Link>
                    </div>
                    <p className="mb-4 text-sm text-slate-500">How we let you know about your schedule. Tap one to choose what it tells you about.</p>
                    <NotificationSettings prefs={prefs} email={me.email} vapidKey={publicKey} admin={me.role === "admin"} />
                    <QuietHoursForm from={me.quietFrom} to={me.quietTo} />
                  </section>
                </div>
                <div className="min-w-0 space-y-6 lg:col-span-2">
                  {calToken && (
                    <section id="calendar" className="card scroll-mt-4 p-4 sm:p-6">
                      <h2 className="font-semibold">My Calendar Feed</h2>
                      <CalendarFeedCard feedUrl={`${origin}${calendarFeedPath(calToken)}`} />
                    </section>
                  )}
                </div>
              </div>
            ),
          },
          {
            key: "security",
            label: "Sign-In and Security",
            short: "Security",
            content: (
              <div className="grid gap-6 lg:grid-cols-5">
                <div className="min-w-0 space-y-6 lg:col-span-3">
                  <section id="sign-in" className="card scroll-mt-4 p-4 sm:p-6">
                    <h2 className="mb-3 font-semibold">Sign-In</h2>
                    <SignInSettings
                      hasPassword={signIn.hasPassword}
                      keys={signIn.keys}
                      min={rules().passwordMin}
                      twoStep={signIn.twoStep}
                      method={me.role !== "employee" ? await effectiveSignInMethod(me.id) : undefined}
                    />
                  </section>
                  {features().clockIn && (await autoClockOutOn()) && (
                    <section id="location" className="card scroll-mt-4 p-4 sm:p-6">
                      <h2 className="font-semibold">Location for Automatic Clock-Out</h2>
                      <p className="mb-3 text-sm text-slate-500">
                        {me.locationConsentAt
                          ? "On: while you're on the clock and CallTime is open, your phone sends its location so you can be clocked out if you leave. Only the distance is kept."
                          : "Off: your location isn't used. You'll be asked again the next time you're on the clock."}
                      </p>
                      <form action={saveLocationConsent}>
                        <input type="hidden" name="on" value={me.locationConsentAt ? "0" : "1"} />
                        <button className="btn-secondary">{me.locationConsentAt ? "Turn Off" : "Turn On"}</button>
                      </form>
                    </section>
                  )}
                </div>
                <div className="min-w-0 space-y-6 lg:col-span-2">
                  <section id="schedule-link" className="card scroll-mt-4 p-4 sm:p-6">
                    <h2 className="font-semibold">My Schedule Link</h2>
                    <p className="mb-3 text-sm text-slate-500">
                      Shows your schedule without signing in. Keep it private. It only shows things: to clock in or make changes, sign in. It works
                      until {formatDay(`${linkUntil} 00:00:00`)}, {linkUntil.slice(0, 4)}, then you get a new one here.
                    </p>
                    <code className="block rounded-lg bg-slate-100 px-3 py-2 text-xs break-all select-all">{`${origin}/my/${me.scheduleToken}`}</code>
                  </section>
                </div>
              </div>
            ),
          },
          {
            key: "record",
            label: "My Record",
            content: (
              <>
                <SeasonStatsCard stats={season} name={me.firstName} badges={earned.length} />
                <p className="-mt-2 mb-6 text-right text-sm">
                  <Link href="/wrap" className="font-medium text-brand hover:underline">
                    Semester Wrap ›
                  </Link>
                </p>
                <div className="grid gap-6 lg:grid-cols-5">
                  <div className="min-w-0 space-y-6 lg:col-span-3">
                    <DownloadShifts day={day} joinedOn={me.joinedOn} />
                    <ShiftSections data={data} day={day} scheduleHref="/my" own />
                    <WorkHistorySection rows={pastWork} />
                  </div>
                  <div className="min-w-0 space-y-6 lg:col-span-2">
                    {(certs.length > 0 || missingCerts.length > 0) && (
                      <PersonCertifications personId={me.id} rows={certs} types={[]} missing={missingCerts} day={day} editable={false} mine />
                    )}
                    {earned.length > 0 && (
                      <section id="achievements" className="card scroll-mt-4">
                        <h2 className="border-b border-slate-100 p-4 font-semibold">
                          My Achievements <span className="font-normal text-slate-500">({earned.length})</span>
                        </h2>
                        <div className="p-4">
                          <Badges rows={earned} />
                        </div>
                      </section>
                    )}
                    <section id="work-history" className="card scroll-mt-4 p-4 sm:p-6">
                      <h2 className="font-semibold">My Work History</h2>
                      <p className="mb-3 text-sm text-slate-500">
                        A one-page PDF of your games, hours, positions, certifications and achievements for a résumé or job application. It has a link
                        an employer can open to confirm it.
                      </p>
                      <a href="/profile/work-history.pdf" className="btn-secondary" download>
                        Download My Work History
                      </a>
                    </section>
                  </div>
                </div>
              </>
            ),
          },
        ]}
      />
    </>
  );
}

/**
 * Download Shifts Worked (Jake, 2026-10-14): a spreadsheet of the person's
 * shifts worked, for dates they pick or a quick range.
 */
function DownloadShifts({ day, joinedOn }: { day: string; joinedOn: string }) {
  const href = (from: string) => `/profile/shifts.csv?from=${from}&to=${day}`;
  const quick = [
    ["Last 30 days", addDays(day, -29)],
    ["Last 90 days", addDays(day, -89)],
    ["This year", `${day.slice(0, 4)}-01-01`],
    ["All time", joinedOn],
  ] as const;
  return (
    <section className="card p-4">
      <h2 className="font-semibold">Download Shifts Worked</h2>
      <p className="mt-1 text-sm text-slate-500">A spreadsheet of the shifts you&apos;ve worked, with dates, times and hours.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {quick.map(([label, from]) => (
          <a key={label} href={href(from)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
            {label}
          </a>
        ))}
      </div>
      <form action="/profile/shifts.csv" className="mt-3 grid grid-cols-2 items-end gap-2">
        <label className="min-w-0">
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={addDays(day, -29)} max={day} className="input" required />
        </label>
        <label className="min-w-0">
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={day} max={day} className="input" required />
        </label>
        <button className="btn-primary col-span-2">Download</button>
      </form>
    </section>
  );
}
