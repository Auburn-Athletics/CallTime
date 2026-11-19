import { WeekAheadSetting } from "./week-ahead";
import { weekAheadChoice } from "@/lib/week-ahead";
import { SchedulerPublishForm } from "./scheduler-publish";
import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { errorCount } from "@/lib/errors";
import { PageHeader, SegmentTabs } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { getDb } from "@/db";
import { people, schedulerPositions, schedulerShowTypes } from "@/db/schema";
import { and, isNull, ne, sql } from "drizzle-orm";
import type { CustomRole } from "@/lib/role-powers";
import { RolesCard } from "./roles";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import { listCustomRoles, requirePage } from "@/lib/permissions";
import {
  AUTO_CLOCK_OUT_MILES,
  autoClockOut,
  BACKUP_CLOCK_OUT_MINUTES,
  backupClockOutMinutes,
  availabilityDueDates,
  schedulerAlertIds,
  schedulerPublish,
  getBranding,
  type Background,
  NAV_COLOR_CHOICES,
  DEFAULT_WEATHER_PLACE,
  weatherEnabled,
  weatherPlace,
  matchupSchool,
  weeklyLimits,
  emailSender,
  departmentName,
  dashboardDepartment,
  tabNames,
  payPeriodStart,
  gameDayContactId,
} from "@/lib/settings";
import { WeatherPlaceForm } from "./weather-place";
import { MatchupSchoolForm } from "./matchup-school";
import { saveAutoClockOutMiles, saveBackgroundLook, saveBackupClockOut, saveFeature, saveWeather } from "./actions";
import {
  ClockInWindowForm,
  EmailSenderForm,
  FeedbackCopyForm,
  GameDayContactForm,
  LateRulesForm,
  ReminderTimesForm,
  WeekAheadTimeForm,
} from "./rule-forms";
import {
  CERT_WARN_CHOICES,
  CLOCK_OUT_GRACE_CHOICES,
  CODE_MINUTE_CHOICES,
  COME_LATE_CHOICES,
  LEAVE_MAX_CHOICES,
  LOCK_ATTEMPT_CHOICES,
  LOCK_MINUTE_CHOICES,
  NEAR_LIMIT_CHOICES,
  NO_SHIFT_LIMIT_CHOICES,
  PASSWORD_MIN_CHOICES,
  rules,
  SESSION_DAY_CHOICES,
  SWAP_DAYS_CHOICES,
} from "@/lib/rules";
import { RuleChoices, TabNamesForm, type Choice } from "./rule-choices";
import { WIDGETS } from "@/lib/dashboard-prefs";
import { SettingsSearch } from "./settings-search";
import { setupChecklist, setupProgress } from "@/lib/setup-checklist";
import { CheckIcon } from "@/components/ui";
import { clearDashboardStart, saveDashboardPanel } from "./actions";
import { WorkPlaces } from "./work-places";
import { isTrainingType } from "@/lib/positions";
import { UnitForm } from "./unit-form";
import { PayPeriodStartForm } from "@/app/payroll/pay-period/start-form";
import { DEFAULT_PERIOD_START } from "@/lib/pay-period";
import { ADMIN_GROUPS, groupOf, pickGroup, type AdminGroup } from "@/lib/admin-groups";

const MILES_LABEL: Record<number, string> = { 0.25: "¼", 0.5: "½" };

// Dropdown choices for the round 3 rules (Jake, 2026-11-01).
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const opts = (list: readonly number[], label: (n: number) => string): Choice[] => list.map((n) => ({ value: String(n), label: label(n) }));
const APPROVAL: Choice[] = [
  { value: "admin", label: "An Administrator Approves" },
  { value: "auto", label: "Automatic, No Approval" },
];
const MONTHS: Choice[] = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: new Date(2000, i, 1).toLocaleString("en-US", { month: "long" }),
}));
const HOURS: Choice[] = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: formatTime(`2000-01-01 ${String(h).padStart(2, "0")}:00:00`),
}));
const field = (name: keyof ReturnType<typeof rules>, label: string, choices: Choice[]) => ({ name, label, value: String(rules()[name]), choices });
import { WeeklyLimitsForm } from "./weekly-limits";
import { AvailabilityDueForm } from "./availability-due";
import { TimeLanguageForm } from "./time-language";
import { formatTime, timePrefs, weekSpan } from "@/lib/time";
import { BackgroundForm, ColorForm, DepartmentNameForm, LogoForm } from "./branding";
import { FeatureHeader, Toggle } from "./toggle";
import { SchedulerAlerts } from "./scheduler-alerts";
import { MAX_ADMINS } from "@/lib/plan";
import { features } from "@/lib/features";
import { dueMonths } from "@/lib/due-months";
import { PermissionsList } from "./permissions";
import { SlackForm } from "./social";
import { AchievementTracker } from "./achievement-tracker";
import { ShiftDetailsSection } from "./shift-details";
import { ClearStaffForm } from "./clear-staff";
import { slackStatus } from "@/lib/slack";
import { notifyTemplates } from "@/lib/notify";
import { NotificationReadiness } from "./notification-readiness";
import { NotifyTemplates } from "./notify-templates";

export const metadata = { title: "Admin settings" };

const SECTIONS = [
  { id: "customization", label: "Customization" },
  { id: "scheduling", label: "Scheduling" },
  { id: "time", label: "Time and Language" },
  { id: "notifications", label: "Notifications" },
  { id: "sign-in", label: "Sign-In" },
  { id: "integration", label: "Integration" },
  { id: "shift-details", label: "Shift Details" },
  { id: "achievements", label: "Achievements" },
  { id: "records", label: "Records" },
  { id: "setup", label: "Setup" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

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
  // Old links keep working: Activity and Your Data are now one Records tab (Jake, 2026-11-14).
  const alias: Record<string, string> = { slack: "integration", activity: "records", data: "records" };
  const wanted = asked ? (alias[asked] ?? asked) : undefined;
  // With no tab picked, open on Setup until the needed steps are done, then on Customization.
  const fallback: Section = wanted ? "customization" : await setupDefault();
  const section: Section = SECTIONS.find((s) => s.id === wanted)?.id ?? fallback;
  return (
    <>
      <PageHeader title="Admin settings" subtitle="Your department's look, scheduling rules, time and language, notifications, and integrations." />
      <SettingsSearch />
      {section !== "setup" && <SetupBanner />}
      <SegmentTabs
        label="Admin settings sections"
        items={SECTIONS.map((s) => ({ href: `/admin?section=${s.id}`, label: s.label, on: s.id === section }))}
      />
      {section === "customization" && <Customization me={me} />}
      {section === "scheduling" && <Scheduling meId={me.id} group={pickGroup("scheduling", group)} />}
      {section === "time" && <TimeSection />}
      {section === "notifications" && <NotificationsSection group={pickGroup("notifications", group)} />}
      {section === "sign-in" && <SignInSection />}
      {section === "integration" && <IntegrationSection />}
      {section === "shift-details" && <ShiftDetailsSection />}
      {section === "achievements" && <AchievementTracker only={a} sort={sort} />}
      {section === "records" && (
        <>
          <ActivitySection />
          <DataSection meId={me.id} />
        </>
      )}
      {section === "setup" && <SetupSection />}
    </>
  );
}

async function Customization({ me }: { me: { firstName: string; lastName: string } }) {
  const [branding, dashboard, tabs] = await Promise.all([getBranding(), dashboardDepartment(), tabNames()]);
  return (
    <>
      <section id="tab-names" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Tab Names</h2>
        <p className="mb-4 text-sm text-slate-500">
          Call the tabs what your department calls them: pick a tab, then type its new name. Leave the box blank to keep CallTime&apos;s name. Short
          names fit best on phones.
        </p>
        <TabNamesForm names={tabs} />
      </section>

      <section id="dashboard" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Dashboard</h2>
        <p className="mb-4 text-sm text-slate-500">
          Turn a panel off to hide it from everyone&apos;s Dashboard, employees included. To set the layout people start with, arrange your own
          Dashboard with Customize (beside the Dashboard title), then tap Make This Everyone&apos;s Starting Layout. People who already customized
          theirs keep their own.
        </p>
        <ul className="divide-y divide-slate-100">
          {WIDGETS.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm">{w.label}</span>
              <Toggle
                on={!dashboard.off.includes(w.id)}
                label={`Show ${w.label} for everyone`}
                action={saveDashboardPanel}
                fields={{ panel: w.id }}
              />
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm">
          <span className="text-slate-500">
            Starting layout:{" "}
            {dashboard.start
              ? dashboard.start.order
                  .filter((id) => !dashboard.start!.hidden.includes(id))
                  .map((id) => WIDGETS.find((w) => w.id === id)!.label)
                  .join(", ")
              : "CallTime's (every panel, in the usual order)"}
          </span>
          {dashboard.start && (
            <form action={clearDashboardStart}>
              <button className="btn-secondary text-xs">Use CallTime&apos;s Layout</button>
            </form>
          )}
        </div>
      </section>

      <section id="department-name" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Department Name</h2>
        <p className="mb-4 text-sm text-slate-500">
          Shown under the logo in the sidebar and on the sign-in page, in place of &ldquo;CallTime&rdquo; when there&apos;s no logo, and as the sender
          of alerts that don&apos;t come from a person.
        </p>
        <DepartmentNameForm current={branding.departmentName} />
      </section>

      <section id="header-color" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Header color</h2>
        <p className="mb-4 text-sm text-slate-500">
          The color of the bars that hold the tabs: the sidebar on computers and the bottom bar on phones.
        </p>
        <ColorForm current={branding.navColor} choices={NAV_COLOR_CHOICES} logoUrl={branding.logoUrl} />
      </section>

      <section id="secondary-color" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Secondary color</h2>
        <p className="mb-4 text-sm text-slate-500">
          Optional. Colors the bar across the top of every page, where the profile picture sits. Leave it off for a plain top.
        </p>
        <ColorForm
          kind="top"
          current={branding.topColor}
          choices={NAV_COLOR_CHOICES}
          logoUrl={branding.logoUrl}
          initials={`${me.firstName[0] ?? ""}${me.lastName[0] ?? ""}`}
        />
      </section>

      <section id="logo" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Logo</h2>
        <p className="mb-4 text-sm text-slate-500">
          Shown in the top left of every page. A wide SVG or PNG with a see-through background looks best. EPS files need saving as SVG or PNG first.
        </p>
        <LogoForm logoUrl={branding.logoUrl} navColor={branding.navColor} navText={branding.navText} />
      </section>

      <section id="background" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Background Image</h2>
        <p className="mb-4 text-sm text-slate-500">
          Optional. A picture or logo that sits behind everything on the main pages. It&apos;s faded so it doesn&apos;t stand out; turn Fade off to
          show it at full strength.
        </p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <BackgroundPreview background={branding.background} />
          <BackgroundForm url={branding.background?.url ?? null} />
        </div>
        {branding.background && (
          <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-slate-100 pt-4 text-sm">
            <div className="flex items-center gap-3">
              <span className="font-medium">Fade</span>
              <Toggle on={branding.background.faded} label="Fade the background image" action={saveBackgroundLook} fields={{ look: "fade" }} />
            </div>
            <form action={saveBackgroundLook} className="flex items-center gap-3">
              <span className="font-medium">Size</span>
              <span className="inline-flex rounded-lg border border-orange-200 bg-white p-0.5">
                {(
                  [
                    ["fill", "Fill the Page"],
                    ["center", "Centered"],
                  ] as const
                ).map(([fit, label]) => (
                  <button
                    key={fit}
                    name="fit"
                    value={fit}
                    aria-pressed={branding.background!.fit === fit}
                    className={`rounded-md px-3 py-1.5 font-medium ${branding.background!.fit === fit ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    {label}
                  </button>
                ))}
              </span>
            </form>
          </div>
        )}
      </section>
    </>
  );
}

/** A small page with the background behind it, faded and sized as saved. */
function BackgroundPreview({ background }: { background: Background | null }) {
  return (
    <div className="relative h-32 w-56 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50" aria-label="Preview">
      {background && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={background.url}
          alt=""
          className={`absolute inset-0 m-auto ${background.fit === "fill" ? "h-full w-full object-cover" : "h-3/4 w-3/4 object-contain"}`}
          style={{ opacity: background.faded ? 0.12 : 1 }}
        />
      )}
      <div className="relative space-y-2 p-3">
        <div className="h-2.5 w-20 rounded bg-slate-300" />
        <div className="h-10 rounded-md bg-white shadow-sm" />
        <div className="h-10 rounded-md bg-white shadow-sm" />
      </div>
      {!background && <span className="absolute inset-x-0 bottom-2 text-center text-xs text-slate-500">No image</span>}
    </div>
  );
}

async function Scheduling({ meId, group }: { meId: number; group: AdminGroup | null }) {
  // Only the cards behind the button picked, or the ones in no group on the main page (Jake, 2026-11-02).
  const show = (id: string) => groupOf("scheduling", id) === (group?.id ?? null);
  const db = await getDb();
  const [backup, auto, due, limits, staff, showTypes, positions, scopeShows, scopePositions, publishRules, alertIds, roles, contactId] =
    await Promise.all([
      backupClockOutMinutes(),
      autoClockOut(),
      availabilityDueDates(),
      weeklyLimits(),
      listPeople({ includeInactive: true }),
      listShowTypes(),
      listPositions(),
      db.select().from(schedulerShowTypes),
      db.select().from(schedulerPositions),
      schedulerPublish(),
      schedulerAlertIds(),
      listCustomRoles(),
      gameDayContactId(),
    ]);
  const people = staff
    .filter((p) => !p.removedAt)
    .map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      photoVersion: p.photoVersion,
      role: p.role,
      customRoleId: p.customRoleId,
      active: p.active,
      showTypeIds: scopeShows.filter((s) => s.personId === p.id).map((s) => s.showTypeId),
      positionIds: scopePositions.filter((s) => s.personId === p.id).map((s) => s.positionId),
    }));
  const on = features();
  return (
    <>
      <GroupNav section="scheduling" group={group} />
      {show("clock-in") && (
        <section id="clock-in" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="clockIn" on={on.clockIn} title="Employees Clock In">
            {on.clockIn
              ? "Employees clock in and out for their shifts, and hourly rates are paid on the hours they work."
              : "Off: no Time Clock tab or Confirmed Time Sheets, and every rate is a flat rate per shift, paid on published shifts."}
          </FeatureHeader>
          {on.clockIn && (
            <>
              <h3 className="mt-5 font-semibold">Clock-In Window</h3>
              <p className="mb-3 text-sm text-slate-500">How soon before a shift starts employees can clock in.</p>
              <ClockInWindowForm early={rules().clockInEarly} />

              <div id="late" className="mt-6 scroll-mt-4 border-t border-slate-100 pt-5">
                <h3 className="font-semibold">Late Clock-Ins</h3>
                <p className="mb-3 text-sm text-slate-500">
                  How many minutes after a shift starts a clock-in counts as late on time sheets, and which clock-ins the Late Clock-Ins report lists.
                </p>
                <LateRulesForm lateAfter={rules().lateAfter} from={rules().lateReportFrom} to={rules().lateReportTo} />
              </div>

              <div id="auto-clock-out" className="mt-6 flex scroll-mt-4 flex-wrap items-start justify-between gap-3 border-t border-slate-100 pt-5">
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">Auto Clock-Out</h3>
                  <p className="text-sm text-slate-500">
                    {on.autoClockOut
                      ? "CallTime clocks people out who forget: by distance when they leave, and as a backup after their shift ends."
                      : "Off: no one is clocked out automatically and locations aren't checked. People clock themselves out, and you fix missed ones in Time Clock."}
                  </p>
                </div>
                <Toggle on={on.autoClockOut} label="Auto Clock-Out" action={saveFeature} fields={{ feature: "autoClockOut" }} />
              </div>
              {on.autoClockOut && (
                <>
                  <h4 className="mt-4 text-sm font-semibold">By Distance</h4>
                  <p className="mb-3 text-sm text-slate-500">
                    Clocks someone out when they&apos;re farther than this from the office and every venue below. Phones only share their location
                    while CallTime is open, so this checks whenever someone on the clock has it open, and asks them to allow location the first time.
                  </p>
                  <form
                    action={saveAutoClockOutMiles}
                    className="mb-4 inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5"
                  >
                    {[null, ...AUTO_CLOCK_OUT_MILES].map((m) => (
                      <button
                        key={m ?? "off"}
                        name="miles"
                        value={m ?? ""}
                        aria-pressed={m === auto.miles}
                        className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${m === auto.miles ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                      >
                        {m == null ? "Off" : `${MILES_LABEL[m] ?? m} ${m > 1 ? "miles" : "mile"}`}
                      </button>
                    ))}
                  </form>
                  <WorkPlaces places={auto.places} />
                  {auto.miles != null && !auto.places.length && (
                    <p className="mt-2 text-sm text-amber-700">Add the office or a venue to start clocking people out by distance.</p>
                  )}

                  <h4 className="mt-6 text-sm font-semibold">Backup Clock-Out</h4>
                  <p className="mb-3 text-sm text-slate-500">
                    Works even when CallTime is closed: anyone still on the clock this long after their shift ends is clocked out at the shift&apos;s
                    end time, and told. Their time still comes to you for approval.
                  </p>
                  <form action={saveBackupClockOut} className="inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5">
                    {[null, ...BACKUP_CLOCK_OUT_MINUTES].map((m) => (
                      <button
                        key={m ?? "off"}
                        name="minutes"
                        value={m ?? ""}
                        aria-pressed={m === backup}
                        className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${m === backup ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
                      >
                        {m == null ? "Off" : m < 60 ? `${m} min after` : `${m / 60} ${m === 60 ? "hour" : "hours"} after`}
                      </button>
                    ))}
                  </form>
                </>
              )}

              <div id="forgotten-clock-outs" className="mt-6 scroll-mt-4 border-t border-slate-100 pt-5">
                <h3 className="font-semibold">Forgotten Clock-Outs</h3>
                <p className="mb-3 text-sm text-slate-500">
                  When Time Clock flags someone who&apos;s still clocked in: this long after their shift ends, or, for Office Hours and trainings with
                  no shift, this long after they clocked in.
                </p>
                <RuleChoices
                  fields={[
                    field(
                      "clockOutGrace",
                      "After a shift ends",
                      opts(CLOCK_OUT_GRACE_CHOICES, (m) => (m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`)),
                    ),
                    field(
                      "noShiftLimit",
                      "With no shift",
                      opts(NO_SHIFT_LIMIT_CHOICES, (h) => count(h, "hour")),
                    ),
                  ]}
                />
              </div>
            </>
          )}
        </section>
      )}

      {show("game-day-contact") && (
        <section id="game-day-contact" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Game Day Contact</h2>
          <p className="mb-4 text-sm text-slate-500">
            From 3 hours before their shift, crew see Running Late and a Call button for this person on their Dashboard. Only people with a phone
            number are listed.
          </p>
          <GameDayContactForm
            personId={contactId}
            options={staff
              .filter((p) => p.active && !p.removedAt && p.phone?.trim())
              .map((p) => ({ value: String(p.id), label: `${p.lastName}, ${p.firstName}`, hint: p.phone! }))}
          />
        </section>
      )}

      {show("pickups") && (
        <section id="pickups" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="pickups" on={on.pickups} title="Shift Releases and Pickups">
            {on.pickups
              ? "Employees can release shifts they can't work, and pick up released and open shifts."
              : "Off: no Release Shift button, and no open or released shifts are offered. Shifts already released stay released until you fill them."}
          </FeatureHeader>
          {on.pickups && (
            <div className="mt-4">
              <RuleChoices fields={[field("pickupApproval", "When someone picks up a shift", APPROVAL)]} />
              <p className="mt-2 text-xs text-slate-500">
                Automatic puts the shift on their schedule right away. Hour limits and certifications still apply.
              </p>
            </div>
          )}
        </section>
      )}

      {show("swaps") && (
        <section id="swaps" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="swaps" on={on.swaps} title="Shift Swaps">
            {on.swaps
              ? "Employees can offer to trade a shift with a coworker. The coworker accepts first."
              : "Off: no Swap Shift button. Swaps already asked for can still be answered."}
          </FeatureHeader>
          {on.swaps && (
            <div className="mt-4">
              <RuleChoices
                fields={[
                  field("swapApproval", "After the coworker accepts", APPROVAL),
                  field(
                    "swapDays",
                    "Shifts they can swap for, up to",
                    opts(SWAP_DAYS_CHOICES, (d) => `${d} days ahead`),
                  ),
                ]}
              />
            </div>
          )}
        </section>
      )}

      {show("crew-picker") && (
        <section id="crew-picker" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Crew Picker</h2>
          <p className="mb-4 text-sm text-slate-500">
            How far past call time the crew picker looks for people who can come late, and when it warns that someone is close to their weekly hour
            limit.
          </p>
          <RuleChoices
            fields={[
              field(
                "comeLate",
                "Can come late, up to",
                opts(COME_LATE_CHOICES, (m) => (m === 0 ? "Off" : m < 60 ? `${m} minutes` : m === 60 ? "1 hour" : `${m / 60} hours`)),
              ),
              field(
                "nearLimit",
                "Warn within",
                opts(NEAR_LIMIT_CHOICES, (h) => (h === 0 ? "Off" : `${count(h, "hour")} of the limit`)),
              ),
            ]}
          />
        </section>
      )}

      {show("graduation") && (
        <section id="graduation" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Graduation Terms</h2>
          <p className="mb-4 text-sm text-slate-500">
            The month each term ends. Employee profiles offer Spring, Summer and Fall from last year to six years out, and the Shifts by Graduation
            report and staff imports use these months.
          </p>
          <RuleChoices fields={[field("gradSpring", "Spring", MONTHS), field("gradSummer", "Summer", MONTHS), field("gradFall", "Fall", MONTHS)]} />
        </section>
      )}

      {show("certification-warnings") && (
        <section id="certification-warnings" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Certification Warnings</h2>
          <p className="mb-4 text-sm text-slate-500">
            How long before a certification expires that Staff › Certifications and the alerts start warning.
          </p>
          <RuleChoices
            fields={[
              field(
                "certWarnDays",
                "Warn",
                opts(CERT_WARN_CHOICES, (d) => `${d} days before`),
              ),
            ]}
          />
        </section>
      )}

      {show("availability-tab") && (
        <section id="availability-tab" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="availability" on={on.availability} title="Availability Tab">
            {on.availability
              ? "Employees mark the times they can't work, and the crew picker shows it."
              : "Off: no Availability tab and no availability due dates. Availability already saved is kept."}
          </FeatureHeader>
        </section>
      )}

      {on.availability && show("availability-due") && (
        <section id="availability-due" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="availabilityDue" on={on.availabilityDue} title="Availability Due Dates">
            {on.availabilityDue
              ? "The last day employees can put in each month's availability. Anyone who adds or changes availability for a month after its due date shows up on the Late Availability report. Three months show at a time; a month moves off once its date passes. Leave a month blank if it has no due date."
              : "Off: employees can put in availability any time, and there's no Late Availability report."}
          </FeatureHeader>
          {on.availabilityDue && (
            <div className="mt-4">
              <AvailabilityDueForm dates={due} months={dueMonths(due)} />
            </div>
          )}
          {on.availabilityDue && (
            <div id="availability-reminders" className="mt-5 scroll-mt-4 border-t border-slate-100 pt-4">
              <FeatureHeader feature="availabilityReminders" on={on.availabilityReminders} title="Availability Reminders">
                {on.availabilityReminders
                  ? "3 days and 1 day before a month's availability is due, anyone who hasn't put in availability for that month gets a reminder by email and push, at 9 AM. Repeating entries, like a class schedule, don't count as putting it in. Administrators and full-time staff aren't reminded. Each person can turn it off in Profile › Notifications."
                  : "Off: no reminders before availability is due."}
              </FeatureHeader>
            </div>
          )}
        </section>
      )}

      {show("leave-tab") && (
        <section id="leave-tab" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="leave" on={on.leave} title="Leave Tab">
            {on.leave
              ? "Employees request time off, and approved leave keeps them off the crew picker."
              : "Off: no Leave tab and no leave requests. Leave already saved is kept."}
          </FeatureHeader>
          {on.leave && (
            <div className="mt-4">
              <RuleChoices
                fields={[
                  field("leaveApproval", "When someone asks for leave", APPROVAL),
                  field(
                    "leaveMaxDays",
                    "Longest request",
                    opts(LEAVE_MAX_CHOICES, (d) => `${d} days`),
                  ),
                ]}
              />
            </div>
          )}
        </section>
      )}

      {show("hours") && (
        <section id="hours" className="card mb-6 scroll-mt-4 p-5">
          <FeatureHeader feature="hourLimits" on={on.hourLimits} title="Weekly Hour Limits">
            {on.hourLimits
              ? `The most hours each kind of employee can be scheduled ${weekSpan()}. Released and open shifts are only offered to people with enough hours left that week. Leave a box blank for no limit.`
              : "Off: no one has a weekly hour limit, and hour limits don't show anywhere."}
          </FeatureHeader>
          {on.hourLimits && (
            <div className="mt-4">
              <WeeklyLimitsForm limits={limits} />
            </div>
          )}
        </section>
      )}

      {show("scheduler-publishing") && (
        <section id="scheduler-publishing" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="font-semibold">Scheduler Publishing</h2>
          <p className="mb-4 text-sm text-slate-500">
            What schedulers can publish themselves, and only in the show types and positions they schedule. Everything else waits for an administrator
            to publish.
          </p>
          <SchedulerPublishForm
            showTypes={showTypes.map(({ id, name }) => ({ id, name }))}
            checked={publishRules.showTypeIds ?? showTypes.filter(isTrainingType).map((t) => t.id)}
            hourlyOnly={publishRules.hourlyOnly}
          />
        </section>
      )}

      {show("scheduler-alerts") && (
        <section id="scheduler-alerts" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="font-semibold">Scheduler Alerts</h2>
          <p className="mb-4 text-sm text-slate-500">
            Schedulers you turn on get an email (and a push notification, if they use them) when someone releases a shift or asks to pick one up in
            the show types and positions they schedule. Administrators already get these.
          </p>
          <SchedulerAlerts
            initial={alertIds}
            schedulers={people
              .filter((p) => p.role === "scheduler" && p.active)
              .map((p) => ({
                id: p.id,
                firstName: p.firstName,
                lastName: p.lastName,
                photoVersion: p.photoVersion,
                scope: [
                  ...showTypes.filter((t) => p.showTypeIds.includes(t.id)).map((t) => t.name),
                  ...positions.filter((x) => p.positionIds.includes(x.id)).map((x) => x.name),
                ].join(", "),
              }))}
          />
        </section>
      )}

      {show("roles") && (
        <section id="roles" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Roles</h2>
          <p className="mb-4 text-sm text-slate-500">
            The three built-in roles, and roles your department adds. A role built on Scheduler can also do the administrator jobs you pick for it.
          </p>
          <RolesCard
            roles={roles}
            counts={Object.fromEntries(roles.map((r) => [r.id, people.filter((p) => p.customRoleId === r.id && p.role === r.base).length]))}
          />
        </section>
      )}

      {show("pay-period") && (
        <section id="pay-period" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Pay Period</h2>
          <p className="mb-4 text-sm text-slate-500">
            How long pay periods are, and for weekly and 2-week ones, the first day of any of them. Payroll › Pay Period uses this. (Moved here from
            Pay Period, 2026-11-14.)
          </p>
          <PayPeriodStartForm start={await payPeriodStart(DEFAULT_PERIOD_START)} length={rules().periodLength} />
        </section>
      )}

      {show("kronos-unit") && (
        <section id="kronos-unit" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Kronos Unit</h2>
          <p className="mb-4 text-sm text-slate-500">Every shift&rsquo;s pay is divided by this to get units on Payroll › Pay Period.</p>
          <UnitForm dollars={rules().unitDollars} />
        </section>
      )}

      {show("permissions") && <PermissionsSection meId={meId} people={people} showTypes={showTypes} positions={positions} roles={roles} />}
    </>
  );
}

function PermissionsSection({
  meId,
  people,
  showTypes,
  positions,
  roles,
}: {
  meId: number;
  people: React.ComponentProps<typeof PermissionsList>["people"];
  showTypes: Awaited<ReturnType<typeof listShowTypes>>;
  positions: Awaited<ReturnType<typeof listPositions>>;
  roles: CustomRole[];
}) {
  const admins = people.filter((p) => p.role === "admin" && p.active).length;
  return (
    <>
      <section id="permissions" className="card mb-6 scroll-mt-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold">Permissions</h2>
          <p className="text-sm text-slate-500">
            {admins} of {MAX_ADMINS} administrators
          </p>
        </div>
        <p className="mt-1 mb-4 text-sm text-slate-500">Tap someone to change their role. What each role can do is in Roles above.</p>
        <PermissionsList
          meId={meId}
          people={people}
          showTypes={showTypes.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
          positions={positions.map((p) => ({ id: p.id, name: p.name }))}
          roles={roles}
        />
      </section>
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
  const [templates, weekAhead, sender] = await Promise.all([notifyTemplates(), weekAheadChoice(me.id), emailSender()]);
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
      {show("reminders") && (
        <section id="reminders" className="card mb-6 scroll-mt-4 p-5">
          <h2 className="text-lg font-semibold">Shift Reminders</h2>
          <p className="mb-4 text-sm text-slate-500">
            When employees are reminded before a shift. Each person can still turn either reminder off for themselves in their profile.
          </p>
          <ReminderTimesForm first={rules().reminderFirst} second={rules().reminderSecond} />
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
  const [recent, errors] = await Promise.all([listAudit({ limit: 40 }), errorCount(7)]);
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
      <ActivityList entries={recent} byDay />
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
      <section id="face-id" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Face ID for Administrators</h2>
        <p className="text-sm text-slate-500">
          CallTime doesn&apos;t make Face ID required. Face ID lives on one phone or computer, so an administrator who loses or replaces that device,
          or signs in somewhere new on game day, would be locked out with no way back in. Instead, a password plus the emailed code keeps every
          account reachable, and a shorter administrator sign-in time above limits what a lost device can do.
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
  const { done, of } = setupProgress(steps);
  if (done === of) return null;
  const next = steps.find((s) => !s.optional && !s.done)!;
  return (
    <Link
      href="/admin?section=setup"
      className="card mb-4 flex flex-wrap items-center justify-between gap-2 border-l-4 border-l-amber-500 px-4 py-3 text-sm hover:bg-slate-50"
    >
      <span>
        <span className="font-semibold">
          Setup: {done} of {of} done.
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
  const { done, of } = setupProgress(steps);
  return (
    <section id="setup" className="card mb-6 scroll-mt-4 p-5">
      <h2 className="text-lg font-semibold">Setup Checklist</h2>
      <p className="mb-4 text-sm text-slate-500">
        {done === of
          ? "Everything needed is done. This page keeps checking, so come back if something stops working."
          : `${done} of ${of} needed steps done. Each step checks what's really saved, and ticks itself off.`}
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

/**
 * The buttons inside a section (Jake, 2026-11-02): on the section's main page, one button per group;
 * inside a group, its name and a way back.
 */
function GroupNav({ section, group }: { section: string; group: AdminGroup | null }) {
  const label = SECTIONS.find((s) => s.id === section)?.label ?? "";
  if (group)
    return (
      <div className="mb-4">
        <Link href={`/admin?section=${section}`} className="text-sm text-brand hover:underline">
          ‹ Back to {label}
        </Link>
        <h2 className="mt-1 text-xl font-semibold">{group.label}</h2>
      </div>
    );
  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-2">
      {ADMIN_GROUPS[section].map((g) => (
        <Link key={g.id} href={`/admin?section=${section}&group=${g.id}`} className="card block p-4 hover:border-brand hover:shadow-md">
          <span className="flex items-center justify-between gap-2 font-semibold text-brand">
            {g.label}
            <span aria-hidden>›</span>
          </span>
          <span className="mt-1 block text-sm text-slate-500">{g.about}</span>
        </Link>
      ))}
    </div>
  );
}
