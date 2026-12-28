import { redirect } from "next/navigation";
import { typeLabel } from "@/lib/employee-types";
import { features } from "@/lib/features";
import Link from "next/link";
import { Empty, PageHeader, SegmentTabs, ShowTypeChip } from "@/components/ui";
import { hoursReport, listEvents, listPeople, listPositions, listShowTypes } from "@/lib/data";
import { eventCosts } from "@/lib/data/event-costs";
import { money } from "@/lib/money";
import { graduationTerm } from "@/lib/people";
import { graduationPlan } from "@/lib/graduation-plan";
import { isTrainingType } from "@/lib/positions";
import { showColor } from "@/lib/show-colors";
import { addDays, dateLocale, formatHours, formatDay, formatShortDay, hoursBetween, toDate, today, weekStart } from "@/lib/time";
import { requirePagePower } from "@/lib/permissions";
import { availabilityDueDates } from "@/lib/settings";
import { defaultDueMonth, LateAvailability } from "./late-availability";
import { ReleasedShifts } from "./released-shifts";
import { LateClockIns } from "./late-clock-ins";
import { Attendance } from "./attendance";
import { SeasonCompare } from "./season-compare";
import { LinkSelect } from "@/components/link-select";
import { CheckAllEvents, CoverageDownload } from "./coverage-download";
import { ScheduledVsActual } from "./scheduled-vs-actual";

export const metadata = { title: "Reports" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Each report gets its own button, like the Schedule's views (Jake, 2026-10-14). */
const REPORTS = [
  { id: "hours", label: "Hours by Person" },
  { id: "coverage", label: "Event Coverage" },
  { id: "graduation", label: "Shifts by Graduation" },
  { id: "gradplan", label: "Graduation Planner" },
  { id: "trainings", label: "Trainings" },
  { id: "late", label: "Late Availability" },
  { id: "releases", label: "Released Shifts" },
  { id: "lateclock", label: "Late Clock-Ins" },
  { id: "attendance", label: "Attendance" },
  { id: "actual", label: "Scheduled vs. Actual" },
  { id: "seasons", label: "Season Over Season" },
] as const;
type Report = (typeof REPORTS)[number]["id"];

/** Event Coverage covers a day, a week, a month or any dates, like the Schedule (Jake, 2026-10-14). */
const SPANS = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "timeline", label: "Timeline" },
] as const;
type Span = (typeof SPANS)[number]["id"];

/** Hours by Person sorts by any column (Jake, 2026-10-14); numbers start biggest first. */
const SORTS = ["name", "type", "shifts", "hours"] as const;
type Sort = (typeof SORTS)[number];
const TYPE_ORDER = { student: 0, tes: 1, psc: 2, full_time: 3 } as const;

/** The first day of the month `n` months from the one `day` is in. */
function addMonths(day: string, n: number) {
  const d = toDate(`${day.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** Days [from, to) a coverage span covers, around `date`. */
function spanRange(span: Exclude<Span, "timeline">, date: string) {
  if (span === "day") return { from: date, to: addDays(date, 1) };
  if (span === "week") return { from: weekStart(date), to: addDays(weekStart(date), 7) };
  return { from: `${date.slice(0, 7)}-01`, to: addMonths(date, 1) };
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    from?: string;
    to?: string;
    report?: string;
    show?: string;
    span?: string;
    date?: string;
    sort?: string;
    dir?: string;
    month?: string;
    term?: string;
  }>;
}) {
  await requirePagePower("payroll");
  const search = await searchParams;
  // Notifications moved to Admin settings (Jake, 2026-10-20); old links still land there.
  if (search.report === "notifications") redirect("/admin?section=notifications");
  // Late Clock-Ins and Late Availability go when the department turns off clocking in or due dates (Admin settings).
  const reports = REPORTS.filter(
    (r) =>
      ((r.id !== "lateclock" && r.id !== "actual" && r.id !== "attendance") || features().clockIn) && (r.id !== "late" || features().availabilityDue),
  );
  const report: Report = reports.some((r) => r.id === search.report) ? (search.report as Report) : "hours";
  const span: Span = SPANS.some((x) => x.id === search.span) ? (search.span as Span) : "week";
  const date = isDay(search.date) ? search.date! : today();
  // Event Coverage's Day, Week and Month are around `date`; Timeline and the other reports use From and To.
  const spanned = report === "coverage" && span !== "timeline" ? spanRange(span, date) : null;
  const from = spanned?.from ?? (isDay(search.from) ? search.from! : addDays(today(), -13));
  const to = spanned ? addDays(spanned.to, -1) : isDay(search.to) ? search.to! : today();
  const end = addDays(to, 1); // the range includes the end date
  const sort: Sort = SORTS.includes(search.sort as Sort) ? (search.sort as Sort) : "name";
  const dir = search.dir === "asc" || search.dir === "desc" ? search.dir : sort === "shifts" || sort === "hours" ? "desc" : "asc";

  const showId = Number(search.show) || null;
  const link = (over: { report?: Report; show?: number | null; span?: Span; date?: string; sort?: Sort; dir?: string }) => {
    const r = over.report ?? report;
    const q = new URLSearchParams({ report: r });
    const sp = over.span ?? span;
    if (r === "coverage" && sp !== "timeline") {
      q.set("span", sp);
      // From another report, the span starts around today when it's in that report's dates.
      q.set("date", over.date ?? (spanned ? date : from <= today() && today() <= to ? today() : from));
    } else {
      if (r === "coverage") q.set("span", "timeline");
      q.set("from", from);
      q.set("to", to);
    }
    const show = "show" in over ? over.show : showId;
    if (show && (r === "coverage" || r === "graduation")) q.set("show", String(show));
    if (r === "hours" && (over.sort ?? (r === report ? sort : "name")) !== "name") q.set("sort", over.sort ?? sort);
    if (r === "hours" && over.dir) q.set("dir", over.dir);
    return `/reports?${q}`;
  };
  const reportLinks = reports.map((r) => ({
    href: r.id === "releases" || r.id === "gradplan" ? `/reports?report=${r.id}` : link({ report: r.id }),
    label: r.label,
    on: r.id === report,
  }));
  const step = (n: number) => (span === "day" ? addDays(date, n) : span === "week" ? addDays(date, 7 * n) : addMonths(date, n));
  const rangeTitle =
    spanned && span === "day"
      ? formatDay(`${from} 00:00:00`)
      : spanned && span === "month"
        ? toDate(from).toLocaleString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" })
        : `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${to} 00:00:00`)}`;

  const [{ totals: unsorted }, allEvents, showTypes, roster, planPositions] = await Promise.all([
    hoursReport(from, end, report === "graduation" ? showId : null),
    listEvents(from, end),
    listShowTypes(),
    report === "graduation" ? listPeople({ includeInactive: true }) : report === "gradplan" ? listPeople() : [],
    report === "gradplan" ? listPositions() : [],
  ]);
  // Graduation Planner (Jake, 2026-12-27): who graduates in a term and which positions they are trained in.
  const plan = report === "gradplan" ? graduationPlan(roster, planPositions, search.term) : null;
  // Late Availability shows one month at a time, against that month's due date from Admin settings.
  const dueDates = report === "late" ? await availabilityDueDates() : {};
  const dueMonth = search.month && dueDates[search.month] ? search.month : defaultDueMonth(dueDates, today());
  const due = dueMonth ? dueDates[dueMonth] : null;
  const flip = dir === "asc" ? 1 : -1;
  const totals = [...unsorted].sort(
    (a, b) =>
      flip *
        (sort === "type"
          ? TYPE_ORDER[a.type] - TYPE_ORDER[b.type]
          : sort === "shifts"
            ? a.shifts - b.shifts
            : sort === "hours"
              ? a.hours - b.hours
              : a.name.localeCompare(b.name)) || a.name.localeCompare(b.name),
  );
  // Shifts by Graduation (Jake, 2026-10-14): confirmed shifts tallied by expected graduation term.
  // No date: TES, PSC and full-time staff count as their type, anyone else as Blank.
  const gradOf = new Map(roster.map((p) => [p.id, p.graduationDate]));
  const groups = new Map<string, { key: string; label: string; people: string[]; shifts: number; hours: number }>();
  for (const t of totals) {
    const g = gradOf.get(t.personId);
    // Full-time staff get their own row (Jake, 2026-10-14).
    // Everyone else by their employee type (Staff › Employee Types), full-time after the rest.
    const named = typeLabel(t.type, t.employeeTypeId);
    const key = g ? g : !named ? "~~~blank" : t.type === "full_time" ? `~~${named}` : `~${named}`;
    const label = g ? graduationTerm(g) : named || "Blank";
    const row = groups.get(key) ?? { key, label, people: [], shifts: 0, hours: 0 };
    row.people.push(t.name);
    row.shifts += t.shifts;
    row.hours += t.hours;
    groups.set(key, row);
  }
  // Terms in date order, then TES, Full-time and Blank ("~" sorts after digits).
  // Trainings (Jake, 2026-10-14): shifts on training show types only, by training position.
  const trainingTypes = new Set(showTypes.filter(isTrainingType).map((t) => t.id));
  const trainingRows = new Map<
    number,
    { name: string; sessions: Set<number>; filled: number; open: number; hours: number; people: Map<string, number> }
  >();
  for (const e of allEvents.filter((e) => e.showTypeId && trainingTypes.has(e.showTypeId)))
    for (const sh of e.shifts) {
      const row = trainingRows.get(sh.positionId) ?? { name: sh.positionName, sessions: new Set(), filled: 0, open: 0, hours: 0, people: new Map() };
      row.sessions.add(e.id);
      if (sh.personId && sh.status !== "declined") {
        row.filled++;
        row.hours += hoursBetween(sh.startsAt, sh.endsAt);
        row.people.set(sh.personName ?? "Someone", (row.people.get(sh.personName ?? "Someone") ?? 0) + 1);
      } else row.open++;
      trainingRows.set(sh.positionId, row);
    }
  const trainings = [...trainingRows.values()].sort((a, b) => a.name.localeCompare(b.name));
  const trainingTotal = trainings.reduce((n, t) => ({ filled: n.filled + t.filled, open: n.open + t.open, hours: n.hours + t.hours }), {
    filled: 0,
    open: 0,
    hours: 0,
  });
  const byGraduation = [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const totalHours = totals.reduce((n, t) => n + t.hours, 0);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  // The running tally: how many events of each show type in the range, most first (Jake, 2026-10-14).
  const tally = showTypes
    .map((t) => ({ type: t, n: allEvents.filter((e) => e.showTypeId === t.id).length }))
    .filter((t) => t.n > 0)
    .sort((a, b) => b.n - a.n || a.type.name.localeCompare(b.type.name));
  const untyped = allEvents.filter((e) => !e.showTypeId || !typeById.has(e.showTypeId)).length;
  const events = showId ? allEvents.filter((e) => e.showTypeId === showId) : allEvents;
  // Event Coverage's employees, average hours and cost per event (Dec 2 list, Jake).
  const costs = report === "coverage" ? await eventCosts(events, (id) => showTypes.find((t) => t.id === id)?.name ?? null) : new Map();

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle={
          report === "late"
            ? due
              ? `Availability due ${formatDay(`${due} 00:00:00`)}`
              : undefined
            : report === "releases"
              ? isDay(search.from) || isDay(search.to)
                ? rangeTitle
                : "All time"
              : rangeTitle
        }
      />

      {/* Buttons on computers; on phones a dropdown, to save room (Jake, 2026-10-15). */}
      <SegmentTabs label="Reports" className="mb-4 hidden md:block" items={reportLinks} />
      <LinkSelect label="Report" className="mb-4 md:hidden" items={reportLinks} />

      {report === "coverage" && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <SegmentTabs
            label="Event Coverage span"
            tone="brand"
            className=""
            items={SPANS.map((x) => ({ href: link({ span: x.id }), label: x.label, on: x.id === span }))}
          />
          {spanned && (
            <div className="flex items-center gap-1">
              <Link href={link({ date: step(-1) })} className="btn-secondary px-3" aria-label={`Previous ${span}`}>
                ‹
              </Link>
              <Link href={link({ date: today() })} className="btn-secondary">
                Today
              </Link>
              <Link href={link({ date: step(1) })} className="btn-secondary px-3" aria-label={`Next ${span}`}>
                ›
              </Link>
            </div>
          )}
        </div>
      )}

      {!spanned && report !== "late" && report !== "releases" && report !== "seasons" && report !== "gradplan" && (
        <form className="mb-6 flex flex-wrap items-end gap-2">
          <input type="hidden" name="report" value={report} />
          {report === "coverage" && <input type="hidden" name="span" value="timeline" />}
          {report === "hours" && sort !== "name" && <input type="hidden" name="sort" value={sort} />}
          {report === "hours" && search.dir && <input type="hidden" name="dir" value={dir} />}
          {showId && report !== "graduation" && <input type="hidden" name="show" value={showId} />}
          {report === "graduation" && (
            <label>
              <span className="label">Show Type</span>
              <select name="show" defaultValue={showId ?? ""} className="input">
                <option value="">All Show Types</option>
                {showTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="label">From</span>
            <input type="date" name="from" defaultValue={from} className="input" />
          </label>
          <label>
            <span className="label">To</span>
            <input type="date" name="to" defaultValue={to} className="input" />
          </label>
          <button className="btn-secondary">Update</button>
          {report === "hours" && (
            <a href={`/reports/hours.csv?from=${from}&to=${to}`} className="btn-primary">
              Export hours (CSV)
            </a>
          )}
        </form>
      )}
      {spanned && <div className="mb-2" />}

      {report === "hours" && (
        <section className="card">
          <div className="flex items-baseline justify-between border-b border-slate-100 p-4">
            <h2 className="font-semibold">Hours by Person</h2>
            <p className="text-sm text-slate-500">{formatHours(totalHours)} scheduled hours</p>
          </div>
          {totals.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <SortHeader col="name" label="Name" sort={sort} dir={dir} link={link} />
                    <SortHeader col="type" label="Type" sort={sort} dir={dir} link={link} className="hidden sm:table-cell" />
                    <SortHeader col="shifts" label="Shifts" sort={sort} dir={dir} link={link} right />
                    <SortHeader col="hours" label="Hours" sort={sort} dir={dir} link={link} right />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {totals.map((t) => (
                    <tr key={t.personId}>
                      <td className="px-4 py-2">
                        <Link href={`/staff/${t.personId}`} className="hover:underline">
                          {t.name}
                        </Link>
                      </td>
                      <td className="hidden px-4 py-2 text-slate-500 sm:table-cell">{typeLabel(t.type, t.employeeTypeId)}</td>
                      <td className="px-4 py-2 text-right time">{t.shifts}</td>
                      <td className="px-4 py-2 text-right font-medium time">{formatHours(t.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4">
              <Empty>No filled shifts in this range.</Empty>
            </div>
          )}
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">
            Hours run from each shift&apos;s start to its end and count only filled shifts. The CSV has one row per shift, ready to bring into
            payroll.
          </p>
        </section>
      )}

      {report === "coverage" && (
        <>
          <section className="card mb-4 p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Events by Show Type</h2>
              <p className="text-sm text-slate-500">
                {allEvents.length} {allEvents.length === 1 ? "event" : "events"} in all
              </p>
            </div>
            {tally.length || untyped ? (
              <div className="flex flex-wrap gap-2">
                {tally.map(({ type, n }) => {
                  const on = showId === type.id;
                  return (
                    <Link
                      key={type.id}
                      href={link({ show: on ? null : type.id })}
                      aria-current={on ? "true" : undefined}
                      title={on ? "Show every show type" : `Show only ${type.name}`}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                        on ? "border-brand bg-brand-light font-medium" : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${showColor(type.color).dot}`} aria-hidden />
                      {type.name}
                      <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold time">{n}</span>
                    </Link>
                  );
                })}
                {untyped > 0 && (
                  <span className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-500">
                    No show type <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold time">{untyped}</span>
                  </span>
                )}
              </div>
            ) : (
              <Empty>No events in this range.</Empty>
            )}
            {showId && (
              <p className="mt-3 text-xs text-slate-500">
                Showing {typeById.get(showId)?.name ?? "one show type"} only.{" "}
                <Link href={link({ show: null })} className="font-medium text-brand hover:underline">
                  Show All
                </Link>
              </p>
            )}
          </section>

          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4">
              <h2 className="font-semibold">Event Coverage</h2>
              {events.length > 0 && <CoverageDownload allIds={events.map((e) => e.id)} />}
            </div>
            {events.length ? (
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                    <tr>
                      <th className="w-10 py-2 pr-0 pl-4">
                        <CheckAllEvents />
                      </th>
                      <th className="px-4 py-2">Event</th>
                      <th className="hidden px-4 py-2 sm:table-cell">Show type</th>
                      <th className="px-4 py-2 text-right">Employees</th>
                      <th className="px-4 py-2 text-right">Avg. Hours</th>
                      <th className="px-4 py-2 text-right">Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {events.map((e) => {
                      const c = costs.get(e.id)!;
                      return (
                        <tr key={e.id}>
                          <td className="py-2 pr-0 pl-4 align-top">
                            <input
                              type="checkbox"
                              name="id"
                              value={e.id}
                              form="coverage-download"
                              aria-label={`Download ${e.title}`}
                              className="mt-0.5 h-4 w-4 accent-brand"
                            />
                          </td>
                          <td className="px-4 py-2">
                            <Link href={`/events/${e.id}`} className="hover:underline">
                              {e.title}
                            </Link>
                            <span className="block text-xs text-slate-500">{formatShortDay(e.callTime)}</span>
                            {/* On phones the show type sits under the event. */}
                            <span className="mt-1 block sm:hidden">
                              <ShowTypeChip showType={typeById.get(e.showTypeId ?? -1)} />
                            </span>
                          </td>
                          <td className="hidden px-4 py-2 sm:table-cell">
                            <ShowTypeChip showType={typeById.get(e.showTypeId ?? -1)} />
                          </td>
                          <td className="px-4 py-2 text-right time">{c.people}</td>
                          <td className="px-4 py-2 text-right time">{c.avgHours == null ? "–" : formatHours(c.avgHours)}</td>
                          <td className="px-4 py-2 text-right time">
                            {money(c.costCents)}
                            {c.unpriced > 0 && (
                              <span
                                className="block text-xs font-normal text-amber-700"
                                title="These shifts have no pay rate set, so they aren't in the cost."
                              >
                                {c.unpriced} no rate
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4">
                <Empty>No events in this range.</Empty>
              </div>
            )}
          </section>
        </>
      )}

      {report === "graduation" && (
        <section className="card">
          <div className="flex items-baseline justify-between border-b border-slate-100 p-4">
            <h2 className="font-semibold">
              Shifts by Graduation
              {showId && <span className="font-normal text-slate-500"> · {typeById.get(showId)?.name ?? "One show type"}</span>}
            </h2>
            <p className="text-sm text-slate-500">
              {totals.reduce((n, t) => n + t.shifts, 0)} filled shifts · {formatHours(totalHours)} hours
            </p>
          </div>
          {byGraduation.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Graduation</th>
                    <th className="px-4 py-2 text-right">People</th>
                    <th className="px-4 py-2 text-right">Shifts</th>
                    <th className="px-4 py-2 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {byGraduation.map((g) => (
                    <tr key={g.key} className="align-top">
                      <td className="px-4 py-2">
                        <span className={`font-medium ${g.key.startsWith("~") ? "text-slate-500" : ""}`}>{g.label}</span>
                        <span className="block text-xs text-slate-500">{g.people.join(", ")}</span>
                      </td>
                      <td className="px-4 py-2 text-right time">{g.people.length}</td>
                      <td className="px-4 py-2 text-right font-medium time">{g.shifts}</td>
                      <td className="px-4 py-2 text-right time">{formatHours(g.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4">
              <Empty>No filled shifts in this range.</Empty>
            </div>
          )}
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">
            Filled shifts in the range{showId ? " for this show type" : ""}, by each person&apos;s expected graduation. TES and full-time staff
            without a date count as TES and Full-time; anyone else without one counts as Blank.
          </p>
        </section>
      )}

      {report === "gradplan" && plan && (
        <section className="card">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 p-4">
            <div>
              <h2 className="font-semibold">Graduation Planner</h2>
              <p className="text-sm text-slate-500">
                {plan.term
                  ? `${plan.graduates.length} ${plan.graduates.length === 1 ? "student graduates" : "students graduate"} in ${graduationTerm(plan.term)}`
                  : "No graduation terms yet"}
              </p>
            </div>
            {plan.terms.length > 0 && (
              <form className="flex items-end gap-2">
                <input type="hidden" name="report" value="gradplan" />
                <label>
                  <span className="label">Graduation Term</span>
                  <select name="term" defaultValue={plan.term ?? ""} className="input">
                    {plan.terms.map((t) => (
                      <option key={t} value={t}>
                        {graduationTerm(t)}
                      </option>
                    ))}
                  </select>
                </label>
                <button className="btn-secondary">Update</button>
              </form>
            )}
          </div>
          {plan.term ? (
            <>
              <div className="relative overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Position</th>
                      <th className="px-4 py-2 text-right">Trained Now</th>
                      <th className="px-4 py-2 text-right">Graduating</th>
                      <th className="px-4 py-2 text-right">Left After</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plan.rows.map((r) => (
                      <tr key={r.positionId} className="align-top">
                        <td className="px-4 py-2">
                          <span className="font-medium">{r.position}</span>
                          <span className="block text-xs text-slate-500">{r.leaving.join(", ")}</span>
                        </td>
                        <td className="px-4 py-2 text-right time">{r.trainedNow}</td>
                        <td className="px-4 py-2 text-right time">{r.leaving.length}</td>
                        <td className="px-4 py-2 text-right font-medium time">{r.trainedAfter}</td>
                      </tr>
                    ))}
                    {!plan.rows.length && (
                      <tr>
                        <td colSpan={4} className="px-4 py-3 text-slate-500">
                          No one graduating this term is trained in a position.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="border-t border-slate-100 p-4">
                <h3 className="mb-2 text-sm font-semibold">Who Graduates</h3>
                <ul className="space-y-1 text-sm">
                  {plan.graduates.map((g) => (
                    <li key={g.id}>
                      <Link href={`/staff/${g.id}`} className="font-medium hover:underline">
                        {g.name}
                      </Link>
                      <span className="text-slate-500"> · {g.positions.length ? g.positions.join(", ") : "No positions yet"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : (
            <div className="p-4">
              <Empty>No active student has an expected graduation date.</Empty>
            </div>
          )}
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">
            Counts active students by expected graduation term and everyone trained in each position, before and after those students leave.
            {plan.noDate > 0 &&
              ` ${plan.noDate} active ${plan.noDate === 1 ? "student has" : "students have"} no graduation date and ${plan.noDate === 1 ? "isn't" : "aren't"} counted.`}
          </p>
        </section>
      )}

      {report === "late" && <LateAvailability dates={dueDates} month={dueMonth} />}

      {report === "lateclock" && <LateClockIns from={from} end={end} />}
      {report === "attendance" && <Attendance from={from} end={end} />}
      {report === "seasons" && <SeasonCompare />}

      {report === "actual" && <ScheduledVsActual from={from} end={end} />}

      {report === "releases" && <ReleasedShifts from={isDay(search.from) ? search.from : undefined} to={isDay(search.to) ? search.to : undefined} />}

      {report === "trainings" && (
        <section className="card">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
            <h2 className="font-semibold">Trainings</h2>
            <p className="text-sm text-slate-500">
              {trainingTotal.filled} training shifts · {formatHours(trainingTotal.hours)} hours
              {trainingTotal.open > 0 && ` · ${trainingTotal.open} open`}
            </p>
          </div>
          {trainings.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Training position</th>
                    <th className="hidden px-4 py-2 text-right sm:table-cell">Sessions</th>
                    <th className="px-4 py-2 text-right">People</th>
                    <th className="px-4 py-2 text-right">Shifts</th>
                    <th className="hidden px-4 py-2 text-right sm:table-cell">Open</th>
                    <th className="px-4 py-2 text-right">Hours</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trainings.map((t) => (
                    <tr key={t.name} className="align-top">
                      <td className="px-4 py-2">
                        <span className="font-medium">{t.name}</span>
                        <span className="block text-xs text-slate-500">
                          {[...t.people]
                            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                            .map(([name, n]) => (n > 1 ? `${name} (${n})` : name))
                            .join(", ") || "No one scheduled yet"}
                        </span>
                      </td>
                      <td className="hidden px-4 py-2 text-right time sm:table-cell">{t.sessions.size}</td>
                      <td className="px-4 py-2 text-right time">{t.people.size}</td>
                      <td className="px-4 py-2 text-right font-medium time">{t.filled}</td>
                      <td className={`hidden px-4 py-2 text-right time sm:table-cell ${t.open ? "font-medium text-amber-700" : ""}`}>{t.open}</td>
                      <td className="px-4 py-2 text-right time">{formatHours(t.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4">
              <Empty action={trainingTypes.size ? undefined : { href: "/staff/show-types", label: "Open Show Types" }}>
                {trainingTypes.size
                  ? "No trainings in this range."
                  : 'No training show type yet. Name a show type with "Training" in it to use this report.'}
              </Empty>
            </div>
          )}
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">
            Shifts on training show types in the range, by training position. Sessions counts the trainings that position was on; the number after a
            name is how many of its shifts that person had.
          </p>
        </section>
      )}
    </>
  );
}

/** A Hours by Person column heading that sorts by it; clicking the sorted one flips the order. */
function SortHeader({
  col,
  label,
  sort,
  dir,
  link,
  right,
  className = "",
}: {
  col: Sort;
  label: string;
  sort: Sort;
  dir: string;
  link: (over: { sort: Sort; dir: string }) => string;
  right?: boolean;
  className?: string;
}) {
  const on = sort === col;
  const next = on ? (dir === "asc" ? "desc" : "asc") : col === "shifts" || col === "hours" ? "desc" : "asc";
  return (
    <th className={`px-4 py-2 ${right ? "text-right" : ""} ${className}`} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={link({ sort: col, dir: next })} className={`inline-flex items-center gap-1 hover:text-slate-800 ${on ? "text-slate-800" : ""}`}>
        {label}
        <span aria-hidden className={on ? "" : "opacity-30"}>
          {on && dir === "asc" ? "▲" : "▼"}
        </span>
      </Link>
    </th>
  );
}
