import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { PageHeader, SegmentTabs } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { getDb } from "@/db";
import { schedulerPositions, schedulerShowTypes } from "@/db/schema";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import { requirePage, ROLE_LABEL } from "@/lib/permissions";
import {
  availabilityDueDates,
  CLOCK_IN_EARLY_CHOICES,
  clockInEarlyMinutes,
  getBranding,
  NAV_COLOR_CHOICES,
  weatherEnabled,
  weeklyLimits,
} from "@/lib/settings";
import { saveClockInEarly, saveWeather } from "./actions";
import { WeeklyLimitsForm } from "./weekly-limits";
import { AvailabilityDueForm } from "./availability-due";
import { TimeLanguageForm } from "./time-language";
import { timePrefs, today } from "@/lib/time";
import { ColorForm, LogoForm } from "./branding";
import { PermissionsList } from "./permissions";
import { SlackForm } from "./social";
import { slackStatus } from "@/lib/slack";

export const metadata = { title: "Admin settings" };

const SECTIONS = [
  { id: "customization", label: "Customization" },
  { id: "scheduling", label: "Scheduling" },
  { id: "time", label: "Time and Language" },
  { id: "integration", label: "Integration" },
  { id: "activity", label: "Activity" },
] as const;
type Section = (typeof SECTIONS)[number]["id"];

/**
 * Administrators only. Buttons like the Schedule tab's split the page (Jake,
 * 2026-10-14): Customization (colors and logo), Scheduling (clock-in window,
 * hour limits, permissions), Time and Language (2026-10-15), Integration (Weather, Slack) and Activity.
 */
export default async function AdminSettingsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  const me = await requirePage("admin");
  const { section: asked } = await searchParams;
  const section: Section = SECTIONS.find((s) => s.id === (asked === "slack" ? "integration" : asked))?.id ?? "customization";
  return (
    <>
      <PageHeader title="Admin settings" subtitle="Your department's look, scheduling rules, time and language, and integrations." />
      <SegmentTabs
        label="Admin settings sections"
        items={SECTIONS.map((s) => ({ href: s.id === "customization" ? "/admin" : `/admin?section=${s.id}`, label: s.label, on: s.id === section }))}
      />
      {section === "customization" && <Customization me={me} />}
      {section === "scheduling" && <Scheduling meId={me.id} />}
      {section === "time" && <TimeSection />}
      {section === "integration" && <IntegrationSection />}
      {section === "activity" && <ActivitySection />}
    </>
  );
}

async function Customization({ me }: { me: { firstName: string; lastName: string } }) {
  const branding = await getBranding();
  return (
    <>
      <section className="card mb-6 p-5">
        <h2 className="text-lg font-semibold">Header color</h2>
        <p className="mb-4 text-sm text-slate-500">
          The color of the bars that hold the tabs: the sidebar on computers and the bottom bar on phones.
        </p>
        <ColorForm current={branding.navColor} choices={NAV_COLOR_CHOICES} logoUrl={branding.logoUrl} />
      </section>

      <section className="card mb-6 p-5">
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

      <section className="card mb-6 p-5">
        <h2 className="text-lg font-semibold">Logo</h2>
        <p className="mb-4 text-sm text-slate-500">
          Shown in the top left of every page. A wide SVG or PNG with a see-through background looks best. EPS files need saving as SVG or PNG first.
        </p>
        <LogoForm logoUrl={branding.logoUrl} navColor={branding.navColor} navText={branding.navText} />
      </section>
    </>
  );
}

/** The months Availability Due Dates lists: this month and the next 11, plus the 3 before it when they have a date. */
function dueMonths(dates: Record<string, string>) {
  const start = new Date(`${today().slice(0, 7)}-01T00:00:00Z`);
  const month = (i: number) => {
    const d = new Date(start);
    d.setUTCMonth(d.getUTCMonth() + i);
    return d.toISOString().slice(0, 7);
  };
  return [...[-3, -2, -1].map(month).filter((m) => dates[m]), ...Array.from({ length: 12 }, (_, i) => month(i))];
}

async function Scheduling({ meId }: { meId: number }) {
  const db = await getDb();
  const [early, due, limits, staff, showTypes, positions, scopeShows, scopePositions] = await Promise.all([
    clockInEarlyMinutes(),
    availabilityDueDates(),
    weeklyLimits(),
    listPeople({ includeInactive: true }),
    listShowTypes(),
    listPositions(),
    db.select().from(schedulerShowTypes),
    db.select().from(schedulerPositions),
  ]);
  const people = staff
    .filter((p) => !p.removedAt)
    .map((p) => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      photoVersion: p.photoVersion,
      role: p.role,
      active: p.active,
      showTypeIds: scopeShows.filter((s) => s.personId === p.id).map((s) => s.showTypeId),
      positionIds: scopePositions.filter((s) => s.personId === p.id).map((s) => s.positionId),
    }));
  return (
    <>
      <section id="clock-in" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Clock-In Window</h2>
        <p className="mb-4 text-sm text-slate-500">How soon before a shift starts employees can clock in.</p>
        <form action={saveClockInEarly} className="inline-flex max-w-full flex-wrap rounded-lg border border-orange-200 bg-white p-0.5">
          {CLOCK_IN_EARLY_CHOICES.map((m) => (
            <button
              key={m}
              name="minutes"
              value={m}
              aria-pressed={m === early}
              className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${m === early ? "bg-accent text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {m} minutes
            </button>
          ))}
        </form>
      </section>

      <section id="availability-due" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Availability Due Dates</h2>
        <p className="mb-4 text-sm text-slate-500">
          The last day employees can put in each month&apos;s availability. Anyone who adds or changes availability for a month after its due date
          shows up on the Late Availability report in the Reports tab. Leave a month blank if it has no due date.
        </p>
        <AvailabilityDueForm dates={due} months={dueMonths(due)} />
      </section>

      <section id="hours" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Weekly Hour Limits</h2>
        <p className="mb-4 text-sm text-slate-500">
          The most hours each kind of employee can be scheduled Sunday to Saturday. Released and open shifts are only offered to people with enough
          hours left that week. Leave a box blank for no limit.
        </p>
        <WeeklyLimitsForm limits={limits} />
      </section>

      <section id="permissions" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Permissions</h2>
        <dl className="mt-2 mb-4 grid gap-2 text-sm sm:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-semibold">{ROLE_LABEL.employee}</dt>
            <dd className="text-slate-600">Updates their profile, views their schedule, and sets their availability.</dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-semibold">{ROLE_LABEL.scheduler}</dt>
            <dd className="text-slate-600">
              Everything an employee can, plus adding games and picking crew for the show types and positions you pick. Clocks in for Office Hours and
              training.
            </dd>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <dt className="font-semibold">{ROLE_LABEL.admin}</dt>
            <dd className="text-slate-600">
              Full rights to everything: publishing, the time clock and timesheets, leave approval, positions and show types, payroll, reports, staff,
              and accounts.
            </dd>
          </div>
        </dl>
        <PermissionsList
          meId={meId}
          people={people}
          showTypes={showTypes.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
          positions={positions.map((p) => ({ id: p.id, name: p.name }))}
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

async function IntegrationSection() {
  const [slack, weather] = await Promise.all([slackStatus(), weatherEnabled()]);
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
      </section>
      <SlackCard slack={slack} />
    </>
  );
}

function SlackCard({ slack }: { slack: Awaited<ReturnType<typeof slackStatus>> }) {
  return (
    <section id="slack" className="card mb-6 scroll-mt-4 p-5">
      <h2 className="text-lg font-semibold">Slack</h2>
      <p className="mb-4 text-sm text-slate-500">Shows the newest messages from your department channels on everyone&apos;s Dashboard.</p>
      <SlackForm hasToken={slack.hasToken} channels={slack.channels} />
    </section>
  );
}

async function ActivitySection() {
  const recent = await listAudit({ limit: 8 });
  return (
    <section id="activity" className="card mb-6 scroll-mt-4">
      <div className="flex items-baseline justify-between gap-3 border-b border-slate-100 p-5 pb-3">
        <div>
          <h2 className="text-lg font-semibold">Activity</h2>
          <p className="text-sm text-slate-500">The latest changes, and who made them.</p>
        </div>
        <Link href="/admin/activity" className="text-sm font-medium whitespace-nowrap text-brand hover:underline">
          See all ›
        </Link>
      </div>
      <ActivityList entries={recent} />
    </section>
  );
}
