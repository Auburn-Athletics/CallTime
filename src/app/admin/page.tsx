import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { PageHeader } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { getDb } from "@/db";
import { schedulerPositions, schedulerShowTypes } from "@/db/schema";
import { listPeople, listPositions, listShowTypes } from "@/lib/data";
import { requirePage, ROLE_LABEL } from "@/lib/permissions";
import { CLOCK_IN_EARLY_CHOICES, clockInEarlyMinutes, getBranding, NAV_COLOR_CHOICES, weeklyLimits } from "@/lib/settings";
import { saveClockInEarly } from "./actions";
import { WeeklyLimitsForm } from "./weekly-limits";
import { ColorForm, LogoForm } from "./branding";
import { PermissionsList } from "./permissions";
import { SlackForm } from "./social";
import { slackStatus } from "@/lib/slack";

export const metadata = { title: "Admin settings" };

/** Administrators only: the department's colors and logo, and who can do what. */
export default async function AdminSettingsPage() {
  const me = await requirePage("admin");
  const db = await getDb();
  const [early, limits, slack, branding, staff, showTypes, positions, scopeShows, scopePositions, recent] = await Promise.all([
    clockInEarlyMinutes(),
    weeklyLimits(),
    slackStatus(),
    getBranding(),
    listPeople({ includeInactive: true }),
    listShowTypes(),
    listPositions(),
    db.select().from(schedulerShowTypes),
    db.select().from(schedulerPositions),
    listAudit({ limit: 8 }),
  ]);
  const people = staff.map((p) => ({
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
      <PageHeader title="Admin settings" subtitle="Your department's colors and logo, and what each person can do." />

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

      <section id="slack" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Slack</h2>
        <p className="mb-4 text-sm text-slate-500">Shows the newest messages from your department channels on everyone&apos;s Dashboard.</p>
        <SlackForm hasToken={slack.hasToken} channels={slack.channels} />
      </section>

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

      <section id="hours" className="card mb-6 scroll-mt-4 p-5">
        <h2 className="text-lg font-semibold">Weekly hour limits</h2>
        <p className="mb-4 text-sm text-slate-500">
          The most hours each kind of employee can be scheduled Sunday to Saturday. Released and open shifts are only offered to people with enough
          hours left that week. Leave a box blank for no limit.
        </p>
        <WeeklyLimitsForm limits={limits} />
      </section>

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

      <section id="permissions" className="card scroll-mt-4 p-5">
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
          meId={me.id}
          people={people}
          showTypes={showTypes.map((t) => ({ id: t.id, name: t.name, color: t.color }))}
          positions={positions.map((p) => ({ id: p.id, name: p.name }))}
        />
      </section>
    </>
  );
}
