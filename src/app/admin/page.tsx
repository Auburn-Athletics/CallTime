import { WeekAheadSetting } from "./week-ahead";
import { weekAheadChoice } from "@/lib/week-ahead";
import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { errorCount } from "@/lib/errors";
import { PageHeader, SegmentTabs } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { ActivityKeepForm } from "./activity-keep";
import { AdminTwoStepForm } from "./admin-two-step";
import { getDb } from "@/db";
import { people } from "@/db/schema";
import { and, isNull, ne, sql } from "drizzle-orm";
import { requirePage } from "@/lib/permissions";
import { adminTwoStepRule, DEFAULT_WEATHER_PLACE, weatherEnabled, weatherPlace, matchupSchool, emailSender, departmentName, auditKeepDays } from "@/lib/settings";
import { WeatherPlaceForm } from "./weather-place";
import { MatchupSchoolForm } from "./matchup-school";
import { saveCoverageOutlook, saveWeather } from "./actions";
import { coverageOutlookOn } from "@/lib/coverage-outlook";
import { EmailSenderForm, FeedbackCopyForm, ReminderTimesForm, WeekAheadTimeForm } from "./rule-forms";
import {
  CHECKLIST_KEEP_CHOICES,
  UNDO_HOUR_CHOICES,
  CODE_MINUTE_CHOICES,
  LOCK_ATTEMPT_CHOICES,
  LOCK_MINUTE_CHOICES,
  PASSWORD_MIN_CHOICES,
  rules,
  SESSION_DAY_CHOICES,
} from "@/lib/rules";
import { RuleChoices } from "./rule-choices";
import { SettingsSearch } from "./settings-search";
import { setupChecklist, setupProgress } from "@/lib/setup-checklist";
import { CheckIcon } from "@/components/ui";
import { groupOf, pickGroup, type AdminGroup } from "@/lib/admin-groups";
import { count, field, HOURS, opts, WEEKDAY_CHOICES } from "./choices";
import { Customization } from "./customization-section";
import { Scheduling } from "./scheduling-section";
import { GroupNav, SECTIONS, type Section } from "./group-nav";
import { TimeLanguageForm } from "./time-language";
import { timePrefs } from "@/lib/time";
import { FeatureHeader, Toggle } from "./toggle";
import { features } from "@/lib/features";
import { SlackForm } from "./social";
import { AchievementTracker } from "./achievement-tracker";
import { ShiftDetailsSection } from "./shift-details";
import { ChecklistsSection } from "./checklists";
import { ProductionBooksSection } from "./production-books";
import { ClearStaffForm } from "./clear-staff";
import { slackStatus } from "@/lib/slack";
import { notifyTemplates } from "@/lib/notify";
import { NotificationReadiness } from "./notification-readiness";
import { NotifyTemplates } from "./notify-templates";

export const metadata = { title: "Admin settings" };

/**
 * Administrators only. Buttons like the Schedule tab's split the page (Jake,
 * 2026-10-14): Customization (colors and logo), Scheduling (clock-in window,
 * hour limits, permissions), Time and Language (2026-10-15), Notifications (2026-10-20), Integration (Weather, Slack) and Activity.
 */
export default async function AdminSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ section?: string; group?: string; a?: string; sort?: string }>;
}) {
  const me = await requirePage("admin");
  const { section: asked, group, a, sort } = await searchParams;
  // Activity is its own tab again (Jake, 2026-11-20); links to the Records tab it was folded into on 2026-11-14 open it.
  const alias: Record<string, string> = {
    slack: "integration",
    records: "activity",
    checklists: "shift-details",
    "production-books": "shift-details",
  };
  const wanted = asked ? (alias[asked] ?? asked) : undefined;
  // With no tab picked, open on Setup until the needed steps are done, then on Customization.
  const fallback: Section = wanted ? "customization" : await setupDefault();
  const section: Section = SECTIONS.find((s) => s.id === wanted)?.id ?? fallback;
  // Position Checklists and Production Books moved inside Shift Details (Jake, 2026-12-09); old links open their button.
  const groupAsked = group ?? (asked === "checklists" || asked === "production-books" ? asked : undefined);
  return (
    <>
      <PageHeader title="Admin settings" subtitle="Your department's look, scheduling rules, time and language, notifications, and integrations." />
      <SettingsSearch />
      {section !== "setup" && <SetupBanner />}
      {/* Wide screens: a side menu (eleven buttons wrapped to two rows). Narrow screens keep the button strip. */}
      <div className="lg:hidden">
        <SegmentTabs
          label="Admin settings sections"
          items={SECTIONS.map((s) => ({ href: `/admin?section=${s.id}`, label: s.label, on: s.id === section }))}
        />
      </div>
      <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-8">
      <nav aria-label="Admin settings sections" className="card sticky top-4 mb-6 hidden p-2 lg:block">
        {SECTIONS.map((s) => (
          <Link
            key={s.id}
            href={`/admin?section=${s.id}`}
            aria-current={s.id === section ? "page" : undefined}
            className={`block rounded-lg px-3 py-2 text-sm font-medium ${s.id === section ? "bg-accent text-white" : "text-slate-700 hover:bg-slate-100"}`}
          >
            {s.label}
          </Link>
        ))}
      </nav>
      <div className="min-w-0">
      {section === "customization" && <Customization me={me} />}
      {section === "scheduling" && <Scheduling meId={me.id} group={pickGroup("scheduling", group)} />}
      {section === "time" && <TimeSection />}
      {section === "notifications" && <NotificationsSection group={pickGroup("notifications", group)} />}
      {section === "sign-in" && <SignInSection />}
      {section === "integration" && <IntegrationSection />}
      {section === "shift-details" && <ShiftDetailsGroups group={pickGroup("shift-details", groupAsked)} />}
      {section === "achievements" && <AchievementTracker only={a} sort={sort} />}
      {section === "activity" && <ActivitySection />}
      {section === "data" && <DataSection meId={me.id} />}
      {section === "setup" && <SetupSection />}
      </div>
      </div>
    </>
  );
}

/** Shift Details, Position Checklists and Production Books, each behind its own button like Notifications. */
function ShiftDetailsGroups({ group }: { group: AdminGroup | null }) {
  return (
    <>
      <GroupNav section="shift-details" group={group} />
      {group?.id === "templates" && <ShiftDetailsSection />}
      {group?.id === "checklists" && <ChecklistsSection />}
      {group?.id === "production-books" && <ProductionBooksSection />}
    </>
  );
}

async function TimeSection() {
  await getDb(); // fresh Time and Language settings
  return (
    <section className="card mb-6 p-5">
      <h2 className="text-lg font-semibold">Time and Language</h2>
      <p className="mb-4 text-sm text-slate-500">
        The time zone the schedule, time clock and reminders run on, and how dates and times are written everywhere. Picking a country suggests its
        usual formats.
      </p>
      <TimeLanguageForm prefs={timePrefs()} />
    </section>
  );
}

/** Who can get email and push, and the wording of every alert (moved from Reports, Jake 2026-10-20). */
async function NotificationsSection({ group }: { group: AdminGroup | null }) {
  const me = await requirePage("admin");
  const show = (id: string) => groupOf("notifications", id) === (group?.id ?? null);
  const [templates, weekAhead, sender, outlook] = await Promise.all([notifyTemplates(), weekAheadChoice(me.id), emailSender(), coverageOutlookOn()]);
  return (
    <>
      <GroupNav section="notifications" group={group} />
      {show("week-ahead") && (
        <section id="week-ahead" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">The Week Ahead</h2>
          <p className="mb-4 text-sm text-slate-500">
            An email for you: who&apos;s close to their hour limit, released shifts nobody has picked up, who&apos;s on leave, every training, and the
            schedule of events. Each administrator picks how often; the day and time are the same for everyone.
          </p>
          <WeekAheadSetting choice={weekAhead} email={me.email} />
          <div className="mt-4 border-t border-slate-100 pt-4">
            <WeekAheadTimeForm day={rules().weekAheadDay} hour={rules().weekAheadHour} />
          </div>
        </section>
      )}
      {show("changes-email") && (
        <section id="changes-email" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">What Changed This Week</h2>
          <p className="mb-4 text-sm text-slate-500">
            The weekly email about what changed in CallTime goes out on this day, from this time, in your department&apos;s time zone.
          </p>
          <RuleChoices fields={[field("changesDay", "Day", WEEKDAY_CHOICES), field("changesHour", "From", HOURS)]} />
        </section>
      )}
      {show("coverage-outlook") && (
        <section id="coverage-outlook" className="card mb-6 scroll-mt-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">Coverage Outlook</h2>
              <p className="text-sm text-slate-500">
                {outlook
                  ? "On the Week Ahead's day and time, administrators and full-time staff get every empty spot in the next 14 days, with how many qualified people are free for each. Full-time staff only get the show types and positions they schedule, and nothing when those are all filled."
                  : "Off: no Coverage Outlook email. Turn it on to send administrators and full-time staff the empty spots in the next 14 days, with how many qualified people are free for each."}
              </p>
            </div>
            <Toggle on={outlook} label="Coverage Outlook" action={saveCoverageOutlook} />
          </div>
        </section>
      )}
      {show("reminders") && (
        <section id="reminders" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Shift Reminders</h2>
          <p className="mb-4 text-sm text-slate-500">
            When employees are reminded before a shift. Each person can still turn either reminder off for themselves in their profile.
          </p>
          <ReminderTimesForm first={rules().reminderFirst} second={rules().reminderSecond} />
        </section>
      )}
      {show("quiet-hours") && (
        <section id="quiet-hours" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Quiet Hours Starting Times</h2>
          <p className="mb-4 text-sm text-slate-500">
            What Quiet Hours start as when someone turns them on in their Profile. Shift reminders and alerts about a shift happening now still push
            during quiet hours. Each person can change their own times.
          </p>
          <RuleChoices fields={[field("quietFrom", "From", HOURS), field("quietTo", "To", HOURS)]} />
        </section>
      )}
      {show("birthdays") && (
        <section id="birthdays" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="birthdays" on={features().birthdays} title="Birthdays">
            {features().birthdays
              ? "A happy birthday push notification on each person's birthday, the Birthdays panel, and Wish Happy Birthday for coworkers."
              : "Off: no birthday greetings, no Birthdays panel, and no Wish Happy Birthday."}
          </FeatureHeader>
          {features().birthdays && (
            <div className="mt-4">
              <RuleChoices fields={[field("birthdayHour", "Greetings go out at", HOURS)]} />
            </div>
          )}
        </section>
      )}
      {show("email-sender") && (
        <section id="email-sender" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Email Sender</h2>
          <p className="mb-4 text-sm text-slate-500">
            The name people see on CallTime&apos;s emails, and where their replies go. The sending address itself is set when CallTime is set up.
          </p>
          <EmailSenderForm fromName={sender.fromName} replyTo={sender.replyTo} placeholder={(await departmentName()) ?? "CallTime"} />
        </section>
      )}
      {show("feedback-copy") && (
        <section id="feedback-copy" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Feedback and Feature Requests</h2>
          <p className="mb-4 text-sm text-slate-500">
            Leave Feedback and Request a Feature (in everyone&apos;s photo menu) go to CallTime&apos;s maker. Add your email to get a copy too.
          </p>
          <FeedbackCopyForm to={sender.feedbackCopy} />
        </section>
      )}
      {show("who-can-get") && (
        <div id="who-can-get" className="mb-6 scroll-mt-4">
          <NotificationReadiness />
        </div>
      )}
      {show("templates") && (
        <section id="templates" className="card mb-6 scroll-mt-4">
          <div className="border-b border-slate-100 p-5 pb-3">
            <h2 className="text-lg font-semibold">Message Templates</h2>
            <p className="text-sm text-slate-500">
              The wording of each email and push notification. Each person&apos;s name, their shifts and a link to CallTime are filled in when
              it&apos;s sent.
            </p>
          </div>
          <NotifyTemplates templates={templates} />
        </section>
      )}
    </>
  );
}

async function IntegrationSection() {
  const [slack, weather, place, school] = await Promise.all([slackStatus(), weatherEnabled(), weatherPlace(), matchupSchool()]);
  return (
    <>
      <section id="weather" className="card mb-6 scroll-mt-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Weather</h2>
            <p className="text-sm text-slate-500">
              Game Day Weather on the Dashboard, and the weather at game time on employees&apos; upcoming shifts. From the National Weather Service.
            </p>
          </div>
          <form action={saveWeather} className="flex items-center gap-3">
            <input type="hidden" name="on" value={weather ? "0" : "1"} />
            <span className={`text-sm font-medium ${weather ? "text-emerald-700" : "text-slate-500"}`}>{weather ? "On" : "Off"}</span>
            <button
              role="switch"
              aria-checked={weather}
              aria-label="Show weather on the Dashboard"
              className={`relative h-6 w-11 shrink-0 rounded-full transition ${weather ? "bg-brand" : "bg-slate-300"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${weather ? "left-5.5" : "left-0.5"}`} />
            </button>
          </form>
        </div>
        {weather && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <WeatherPlaceForm current={place.name} isDefault={place === DEFAULT_WEATHER_PLACE} />
          </div>
        )}
      </section>
      <section id="matchup" className="card mb-6 scroll-mt-4 p-5">
        <FeatureHeader feature="matchup" on={features().matchup} title="Matchup Preview">
          {features().matchup
            ? "A Matchup Preview button on employees' upcoming games: both teams' records, rankings, RPI or NET, streaks, last results and stat leaders, from ESPN and NCAA.com. It shows on games whose Sport, title or show type names the sport, like Football or Volleyball."
            : "Off: there's no Matchup Preview button on employees' shifts."}
        </FeatureHeader>
        {features().matchup && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <MatchupSchoolForm current={school} />
          </div>
        )}
      </section>
      <SlackCard slack={slack} />
    </>
  );
}

function SlackCard({ slack }: { slack: Awaited<ReturnType<typeof slackStatus>> }) {
  const on = features().slack;
  return (
    <section id="slack" className="card mb-6 scroll-mt-4 p-5">
      <FeatureHeader feature="slack" on={on} title="Slack">
        {on
          ? "Shows the newest messages from your department channels on everyone's Dashboard."
          : "Off: Slack isn't on the Dashboard or in its Customize list."}
      </FeatureHeader>
      {on && (
        <div className="mt-4">
          <SlackForm hasToken={slack.hasToken} channels={slack.channels} />
        </div>
      )}
    </section>
  );
}

/** Your Data (Jake, 2026-10-21): take everything. */
async function DataSection({ meId }: { meId: number }) {
  const db = await getDb();
  const [{ n: others }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(people)
    .where(and(ne(people.id, meId), isNull(people.removedAt)));
  return (
    <section id="data" className="card mb-6 scroll-mt-4 p-5">
      <h2 className="text-lg font-semibold">Your Data</h2>
      <p className="mt-1 text-sm text-slate-500">Your department&apos;s data belongs to your department. You can take all of it, any time.</p>
      <h3 className="mt-5 font-semibold">Export All Data</h3>
      <p className="mb-3 text-sm text-slate-500">
        One spreadsheet with a sheet for everything CallTime keeps: staff, show types, positions, pay rates, games, shifts and their history, time
        sheets, leave, availability, certifications, polls, settings and the activity log. Passwords, sign-in codes, private schedule links and keys
        for other services are left out, and so are uploaded files.
      </p>
      <a href="/admin/export-all" className="btn-primary inline-block">
        Export All Data
      </a>
      <h3 id="keep" className="mt-8 scroll-mt-4 font-semibold">
        How Long Things Are Kept
      </h3>
      <p className="mb-3 text-sm text-slate-500">
        Position Checklist ticks are deleted this many days after they&apos;re made, and a Delete Schedule can be undone for this many hours. The
        Activity Log has its own setting under Activity.
      </p>
      <RuleChoices
        fields={[
          field(
            "checklistKeepDays",
            "Keep Checklist ticks",
            opts(CHECKLIST_KEEP_CHOICES, (n) => `${n} days`),
          ),
          field(
            "undoHours",
            "Undo a delete for",
            opts(UNDO_HOUR_CHOICES, (n) => `${n} ${n === 1 ? "hour" : "hours"}`),
          ),
        ]}
      />
      <h3 id="limits" className="mt-8 scroll-mt-4 font-semibold">
        Built-In Limits
      </h3>
      <p className="mb-2 text-sm text-slate-500">
        These are fixed in CallTime so everyone knows what to expect. They are listed here, not changeable.
      </p>
      <ul className="mb-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        <li>
          Uploads: a logo up to 2 MB, a background image up to 5 MB, profile photos up to 4 MB, certification proof up to 5 MB, documents and
          checklists up to 10 MB.
        </li>
        <li>Excel and CSV imports: up to 2 MB, or 10 MB for Work History.</li>
        <li>A game can repeat up to 60 times, a position can offer up to 100 open shifts, and one bulk edit changes up to 500 shifts.</li>
        <li>Check Schedule looks 180 days ahead.</li>
        <li>
          Emailed sign-in codes: 5 tries per code, 5 codes per 15 minutes, and 20 wrong codes in a day before codes pause until the next day and
          administrators are told.
        </li>
      </ul>
      <h3 id="clear-staff" className="mt-8 font-semibold">
        Clear Staff
      </h3>
      <p id="clear-staff-note" className="mb-3 text-sm text-slate-500">
        Before your staff sign up, take every test employee off: this deletes everyone but you, the same way as Delete on the Staff page. Their
        upcoming shifts become open spots, and anything they already worked stays in Reports and Payroll. Games, show types and positions stay.
      </p>
      <ClearStaffForm others={others} />
    </section>
  );
}

async function ActivitySection() {
  // Grouped by day, each day opening and closing (Jake, 2026-11-03), so a longer list stays easy to scan.
  const [recent, errors, keepDays] = await Promise.all([listAudit({ limit: 40 }), errorCount(7), auditKeepDays()]);
  return (
    <section id="activity" className="card mb-6 scroll-mt-4">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 p-5 pb-3">
        <div>
          <h2 className="text-lg font-semibold">Activity</h2>
          <p className="text-sm text-slate-500">The latest changes by day, and who made them. Select a day to open or close it.</p>
        </div>
        <Link href="/admin/activity" className="text-sm font-medium whitespace-nowrap text-brand hover:underline">
          See all ›
        </Link>
      </div>
      <form action="/admin/activity" className="flex max-w-md gap-2 px-5 pt-4" role="search">
        <input name="q" placeholder="Search a name, game or change" className="input" aria-label="Search activity" />
        <button className="btn-secondary">Search</button>
      </form>
      <ActivityList entries={recent} byDay />
      <div id="activity-keep" className="scroll-mt-4 border-t border-slate-100 px-5 py-4">
        <ActivityKeepForm days={keepDays} />
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t border-slate-100 px-5 py-3">
        <p className="text-sm text-slate-500">
          {errors === 0 ? "No errors in the last 7 days." : `${errors} ${errors === 1 ? "error" : "errors"} in the last 7 days.`}
        </p>
        <Link href="/admin/errors" className="text-sm font-medium whitespace-nowrap text-brand hover:underline">
          Errors ›
        </Link>
      </div>
    </section>
  );
}

/**
 * Admin settings › Sign-In (Jake, 2026-11-01): how long a sign-in lasts, password lockouts, emailed codes and the
 * shortest password. Face ID can't be required for administrators: see the note on the page.
 */
async function SignInSection() {
  await getDb(); // fresh rules
  const twoStepRule = await adminTwoStepRule();
  const days = (d: number) => count(d, "day");
  return (
    <>
      <section id="sessions" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Stay Signed In</h2>
        <p className="mb-4 text-sm text-slate-500">
          How long someone stays signed in on a device before they have to sign in again. Administrators can have a shorter time, since they can see
          pay and change everything. A change counts from each person&apos;s next sign-in.
        </p>
        <RuleChoices
          fields={[
            field("sessionDays", "Everyone", opts(SESSION_DAY_CHOICES, days)),
            field("adminSessionDays", "Administrators", opts(SESSION_DAY_CHOICES, days)),
          ]}
        />
      </section>
      <section id="passwords" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Passwords</h2>
        <p className="mb-4 text-sm text-slate-500">
          After this many wrong passwords in a row, password sign-in for that account waits. The emailed code still works, so the real person is never
          locked out. A longer shortest password counts the next time someone sets theirs.
        </p>
        <RuleChoices
          fields={[
            field(
              "lockAttempts",
              "Wrong passwords allowed",
              opts(LOCK_ATTEMPT_CHOICES, (n) => `${n} in a row`),
            ),
            field(
              "lockMinutes",
              "Then wait",
              opts(LOCK_MINUTE_CHOICES, (m) => (m === 60 ? "1 hour" : `${m} minutes`)),
            ),
            field(
              "passwordMin",
              "Shortest password",
              opts(PASSWORD_MIN_CHOICES, (n) => `${n} characters`),
            ),
          ]}
        />
      </section>
      <section id="codes" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Emailed Sign-In Codes</h2>
        <p className="mb-4 text-sm text-slate-500">
          How long a code works after it&apos;s emailed. Shorter is safer; longer helps when email is slow.
        </p>
        <RuleChoices
          fields={[
            field(
              "codeMinutes",
              "Codes work for",
              opts(CODE_MINUTE_CHOICES, (m) => `${m} minutes`),
            ),
          ]}
        />
      </section>
      <section id="require-two-step" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Require 2-Step for Administrators</h2>
        <p className="text-sm text-slate-500">
          Off to start. When you turn it on, pick a start day after today. Until then administrators see a reminder. From that day, an administrator who
          signs in with only an emailed code works as an employee until they turn on 2-Step Sign-In or Face ID in Profile › Sign-In, so nobody is locked
          out and it takes about a minute. If one loses their phone and backup codes, another administrator turns it off for them on their Staff page
          under Admin actions.
        </p>
        <AdminTwoStepForm rule={twoStepRule} />
      </section>
      <section id="face-id" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Face ID for Administrators</h2>
        <p className="text-sm text-slate-500">
          Face ID alone isn&apos;t required. It lives on one phone or computer, so an administrator who loses or replaces that device, or signs in
          somewhere new on game day, would be locked out with no way back in. 2-Step Sign-In asks for a code from an authenticator app instead and comes
          with backup codes. Anyone can turn either on in Profile › Sign-In, and the setting above can require one of them for administrators. If someone
          loses their phone and their backup codes, turn it off for them on their Staff page under Admin actions.
        </p>
      </section>
    </>
  );
}

async function setupDefault(): Promise<Section> {
  const { done, of } = setupProgress(await setupChecklist());
  return done < of ? "setup" : "customization";
}

/** A line above every section while required setup steps are left (Jake, 2026-11-01). */
async function SetupBanner() {
  const steps = await setupChecklist();
  const { done, of, all, allDone } = setupProgress(steps);
  if (done === of) return null;
  const next = steps.find((s) => !s.optional && !s.done)!;
  return (
    <Link
      href="/admin?section=setup"
      className="card mb-4 flex flex-wrap items-center justify-between gap-2 border-l-4 border-l-amber-500 px-4 py-3 text-sm hover:bg-slate-50"
    >
      <span>
        <span className="font-semibold">
          Setup: {allDone} of {all} steps done ({of - done} needed {of - done === 1 ? "step" : "steps"} left).
        </span>{" "}
        <span className="text-slate-600">Next: {next.title}.</span>
      </span>
      <span className="font-medium text-brand">See What&apos;s Left ›</span>
    </Link>
  );
}

/** Admin settings › Setup: the checklist a new department follows (Jake, 2026-11-01). */
async function SetupSection() {
  const steps = await setupChecklist();
  const { done, of, all, allDone } = setupProgress(steps);
  return (
    <section id="setup" className="card mb-6 scroll-mt-4 p-5">
      <h2 className="text-lg font-semibold">Setup Checklist</h2>
      <p className="mb-4 text-sm text-slate-500">
        {done === of
          ? "Everything needed is done. This page keeps checking, so come back if something stops working."
          : `${allDone} of ${all} steps done; ${of - done} of the ${of} needed ones ${of - done === 1 ? "is" : "are"} left. Each step checks what's really saved, and ticks itself off.`}
      </p>
      <ol className="divide-y divide-slate-100">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-start gap-3 py-3">
            <span
              className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                s.done ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 ring-1 ring-slate-300 ring-inset"
              }`}
            >
              <span aria-hidden>{s.done ? <CheckIcon className="h-3.5 w-3.5" /> : i + 1}</span>
              <span className="sr-only">{s.done ? "Done:" : `Step ${i + 1}, not done:`}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-medium ${s.done ? "text-slate-500" : ""}`}>
                {s.title}
                {s.optional && <span className="ml-2 text-xs font-normal text-slate-500">Optional</span>}
              </p>
              <p className="text-sm text-slate-500">{s.detail}</p>
            </div>
            {!s.done && (
              // A plain link: Next's Link doesn't follow an address that changes ?section= and has a #section.
              <a href={s.href} className="btn-secondary btn-sm shrink-0">
                {s.outside ? "Check" : "Go"}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
