import Link from "next/link";
import { sportOf, withoutSport } from "@/lib/matchup-sports";
import { SportIcon } from "@/components/sport-icon";
import { MiniCalendar } from "@/components/mini-calendar";
import { PersonSearch } from "@/components/person-search";
import { ScheduleTools } from "@/components/schedule-tools";
import { ShowFilter } from "@/components/show-filter";
import { allows, parseFilter, type ScheduleFilter } from "@/lib/schedule-filter";
import { byShowType, EmployeeView, ListView, PositionView, ShowTypeHeading } from "./crew-views";
import { BulkEditButton, BulkEditProvider } from "./bulk-edit";
import { AddShift } from "./add-shift";
import { Empty, isReleased, PageHeader, SeenEye, ShiftTag, ShowTypeChip } from "@/components/ui";
import type { ShowType } from "@/db/schema";
import {
  coverage,
  listEvents,
  listPeople,
  listPositions,
  listShowTypesWithPositions,
  unavailableBetween,
  payRateLookup,
  type EventWithShifts,
} from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { addDays, dateLocale, dayKey, formatDay, formatShortDay, formatTime, toDate, today, weekdayHeaders, weekStart } from "@/lib/time";
import { Suspense } from "react";
import { PhoneDefaultView } from "./phone-view";
import { isClockInType, isStaffShiftType } from "@/lib/positions";
import { can, canManageGames, canSchedule, isAdmin, publishCheck, requirePage, staffShiftCheck } from "@/lib/permissions";

export const metadata = { title: "Schedule" };

const VIEWS = ["day", "week", "month", "timeline", "positions", "employees", "list"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABELS: Record<View, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  timeline: "Timeline",
  positions: "Positions",
  employees: "Employees",
  list: "List",
};
/** The view buttons in two groups: crew views, and calendar views. */
const VIEW_GROUPS: { label: string; views: View[]; on: string; border: string }[] = [
  { label: "Crew", views: ["positions", "employees", "list"], on: "bg-accent text-white", border: "border-orange-200" },
  // Month left the Calendar buttons (Jake, 2026-11-03): the "November at a Glance" link under the small calendar opens it.
  { label: "Calendar", views: ["day", "week", "timeline"], on: "bg-brand text-white", border: "border-slate-300" },
];
/** Views that always cover one Sunday-to-Saturday week. */
const WEEK_VIEWS: View[] = ["week"];
/** The crew views show a day, a week (the default) or a month (Jake, 2026-10-13). */
const CREW_VIEWS: View[] = ["positions", "employees", "list"];
const SPANS = ["day", "week", "month"] as const;
type Span = (typeof SPANS)[number];
/** The span a view covers: crew views pick theirs; day, week and month are their own. */
function spanOf(view: View, search: Search): Span | null {
  if (CREW_VIEWS.includes(view)) return SPANS.includes(search.span as Span) ? (search.span as Span) : "week";
  return view === "day" || view === "week" || view === "month" ? view : null;
}
const MAX_TIMELINE_DAYS = 92;
const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

type Search = { publish?: string; view?: string; date?: string; from?: string; to?: string; f?: string; person?: string; span?: string };

/** The date range a view covers: [from, to). */
function rangeFor(view: View, date: string, search: Search): { from: string; to: string } {
  const span = spanOf(view, search);
  if (span === "day") return { from: date, to: addDays(date, 1) };
  if (span === "week") {
    const from = weekStart(date);
    return { from, to: addDays(from, 7) };
  }
  if (span === "month") {
    const first = `${date.slice(0, 7)}-01`;
    const from = weekStart(first);
    // The calendar shows six weeks; the crew views show the weeks that touch the month.
    if (view !== "month") return { from, to: addDays(weekStart(addDays(shiftDate("month", first, 1), -1)), 7) };
    return { from, to: addDays(from, 42) };
  }
  let from = isDay(search.from) ? search.from! : date;
  let to = isDay(search.to) ? search.to! : addDays(from, 27);
  if (to < from) [from, to] = [to, from];
  const last = addDays(from, MAX_TIMELINE_DAYS - 1);
  return { from, to: addDays(to > last ? last : to, 1) };
}

function shiftDate(view: View, date: string, dir: 1 | -1, span: Span | null = spanOf(view, {})): string {
  if (span === "day") return addDays(date, dir);
  if (span === "week" || WEEK_VIEWS.includes(view)) return addDays(date, 7 * dir);
  const d = toDate(date);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + dir);
  return d.toISOString().slice(0, 10);
}

function title(view: View, date: string, from: string, to: string, span: Span | null) {
  if (span === "day") return formatDay(`${date} 00:00:00`);
  if (span === "month") {
    return toDate(date).toLocaleString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
  }
  return `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(to, -1)} 00:00:00`)}`;
}

function daysIn(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  return days;
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requirePage("scheduler");
  // Shift blocks on the crew views open the crew picker for positions the viewer schedules.
  const canPick = (showTypeId: number | null, positionId: number) => canSchedule(viewer, showTypeId, positionId);
  // A scheduler only sees Publish when something in view is theirs to publish, and it says what (walkthrough,
  // 2026-11-13): before, every scheduler saw Publish and most of it was an administrator's job.
  const mayPublish = await publishCheck(viewer);
  const limitedPublisher = !isAdmin(viewer) && !viewer.powers.has("publish");
  const search = await searchParams;
  // Positions is the default view (Jake, 2026-10-13).
  const view: View = VIEWS.includes(search.view as View) ? (search.view as View) : "positions";
  const date = isDay(search.date) ? search.date! : today();
  const filter = parseFilter(search.f);
  // A new game starts on the show type being looked at, when there is just one.
  const showId = filter?.size === 1 ? [...filter.keys()][0] : undefined;
  const { from, to } = rangeFor(view, date, search);
  const span = spanOf(view, search);

  // All the lookups side by side (Dec 1 list, Jake: the Schedule tab was slow). The crew views' extras used to wait
  // for the first batch to finish before starting.
  const wantsCrew = view === "positions" || view === "employees";
  const [showTypes, allEvents, people, crew] = await Promise.all([
    listShowTypesWithPositions(),
    listEvents(from, to),
    listPeople(),
    wantsCrew ? Promise.all([listPositions(), unavailableBetween(from, to), payRateLookup()]) : null,
  ]);

  // Searching for an employee narrows every view to the games they work, and each game to their own shifts.
  const focus = people.find((p) => p.id === Number(search.person));
  // The show type and position filter keeps games of the picked show types, and only the picked positions on them.
  const filtered = filter
    ? allEvents
        .filter((e) => allows(filter, e.showTypeId))
        .map((e) => ({ ...e, shifts: e.shifts.filter((s) => allows(filter, e.showTypeId, s.positionId)) }))
        .filter((e) => e.shifts.length > 0 || filter.get(e.showTypeId!) === "all")
    : allEvents;
  const events = focus
    ? filtered.map((e) => ({ ...e, shifts: e.shifts.filter((s) => s.personId === focus.id) })).filter((e) => e.shifts.length > 0)
    : filtered;
  const noShifts = !!focus && events.length === 0;
  // A month on the Positions and Employees views is one grid per week, stacked.
  const allDays = daysIn(from, to);
  const chunks = span === "month" ? Array.from({ length: allDays.length / 7 }, (_, i) => allDays.slice(i * 7, i * 7 + 7)) : [allDays];
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  // Each day's games with each show type's together, in show type order (Jake, 2026-10-14).
  const byDay = new Map<string, EventWithShifts[]>();
  for (const { items } of byShowType(events, (e) => e.showTypeId ?? null, typeById))
    for (const e of items) {
      const k = dayKey(e.callTime);
      byDay.set(k, [...(byDay.get(k) ?? []), e]);
    }

  // Builds a link that keeps the current view, date, and filter unless overridden.
  const href = (over: Partial<Record<keyof Search, string | undefined>>) => {
    const params = new URLSearchParams();
    const merged: Search = {
      view,
      date,
      f: search.f,
      person: focus ? String(focus.id) : undefined,
      from: search.from,
      to: search.to,
      span: search.span,
      ...over,
    };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
    return `/schedule?${params}`;
  };

  // Crew views (Positions, Employees, List) pair with Day, Week or Month (Jake, 2026-10-13): with a crew view on,
  // those calendar buttons set how much it shows. Clicking the lit crew view again goes back to the plain calendar.
  const crewOn = CREW_VIEWS.includes(view);
  const asSpan = (v: View) => (v === "week" ? undefined : v);
  const viewButton = (v: View): { link: string; on: boolean; hint?: string } => {
    const reset = { from: undefined, to: undefined };
    if (CREW_VIEWS.includes(v)) {
      if (v === view) return { link: href({ ...reset, view: span ?? "week", span: undefined }), on: true, hint: "Click again for the calendar" };
      const keep = crewOn ? search.span : view === "day" || view === "month" ? view : undefined;
      return { link: href({ ...reset, view: v, span: keep }), on: false };
    }
    if (crewOn && (v === "day" || v === "week" || v === "month")) return { link: href({ span: asSpan(v) }), on: span === v };
    return { link: href({ ...reset, view: v, span: undefined }), on: v === view };
  };

  // Show types the viewer can add games for, so Add shift and each cell's + can start a new game.
  // Schedulers add trainings, not games (Nov 30 list, Jake), so they're offered only the training show types.
  const newGameTypes = showTypes.filter((t) => canManageGames(viewer, t.id) && (isAdmin(viewer) || isStaffShiftType(t)));
  const allPositions = newGameTypes.length ? (crew?.[0] ?? (await listPositions())) : [];

  // Printed schedules say what they're narrowed to, since the filters don't print.
  const printNote = [
    filter &&
      `Show types: ${showTypes
        .filter((t) => filter.has(t.id))
        .map((t) => t.name)
        .join(", ")}`,
    focus && `Only ${focus.firstName} ${focus.lastName}'s shifts`,
  ].filter(Boolean);

  // Bulk Edit (Jake, 2026-11-26): the Positions and Employees views can check shifts and change them together.
  // Full-Time Staff's Edit works on Training and Clock-In shifts only (Dec 1 list, Jake); null = no limit.
  const mayEdit = await staffShiftCheck(viewer);
  const editableShiftIds = isAdmin(viewer) ? null : allEvents.filter((e) => mayEdit(e.showTypeId)).flatMap((e) => e.shifts.map((s) => s.id));
  const bulkPositions = crew ? crew[0].filter((p) => showTypes.some((t) => canPick(t.id, p.id))) : [];
  return (
    <BulkEditProvider
      editableShiftIds={editableShiftIds}
      positions={bulkPositions.map(({ id, name }) => ({ id, name }))}
      people={people.map((p) => ({ id: p.id, name: `${p.lastName}, ${p.firstName}` }))}
    >
      <Suspense>
        <PhoneDefaultView />
      </Suspense>
      {/* The schedule prints sideways so a week fits across the page (Tools › Print Schedule). */}
      <style>{"@media print { @page { size: landscape; margin: 0.4in } }"}</style>
      <PageHeader
        title="Schedule"
        subtitle={title(view, date, from, to, span)}
        actions={
          <>
            {/* + Add Game opens the New Game form here; it replaced the New Game button (Jake, 2026-10-14). */}
            <AddShift
              games={[]}
              positions={allPositions.map((p) => ({ id: p.id, name: p.name }))}
              showTypes={newGameTypes}
              days={view === "day" ? [date] : daysIn(from, to)}
              showTypeId={showId}
              trainingOnly={!isAdmin(viewer)}
              primary
            />
            {/* Full-Time Staff also get Add Office Hours - CLOCK IN (Dec 1 list, Jake): the same window, starting on that show type. */}
            {!isAdmin(viewer) && newGameTypes.some(isClockInType) && (
              <AddShift
                games={[]}
                positions={allPositions.map((p) => ({ id: p.id, name: p.name }))}
                showTypes={newGameTypes}
                days={view === "day" ? [date] : daysIn(from, to)}
                showTypeId={showId}
                trainingOnly
                clockIn
              />
            )}
            {/* On phones Coverage and Check Schedule move into Tools, so the shifts start on the first screen (Jake, 2026-11-13). */}
            <span className="hidden sm:contents">
              <Link href="/coverage" className="btn-secondary">
                Coverage
              </Link>
            </span>
            <ScheduleTools
              date={date}
              from={from}
              to={to}
              showTypes={showTypes.map(({ id, name, color }) => ({ id, name, color }))}
              unpublished={allEvents.reduce((n, e) => n + e.shifts.filter((s) => !s.publishedAt && mayPublish(e.showTypeId, s.positionId)).length, 0)}
              canDelete={isAdmin(viewer)}
              canCopyImport={isAdmin(viewer)}
              // Schedulers open it for anything of theirs that's unpublished: they publish trainings, and ask an
              // administrator to publish games (Nov 30 list, Jake).
              canPublish={
                !limitedPublisher || allEvents.some((e) => e.shifts.some((s) => !s.publishedAt && canSchedule(viewer, e.showTypeId, s.positionId)))
              }
              publishLabel={limitedPublisher ? "Ready to Publish" : "Publish"}
              openPublish={(() => {
                const [f, t] = (search.publish ?? "").split("_");
                return isDay(f) && isDay(t) && (isAdmin(viewer) || viewer.powers.has("publish")) ? { from: f, to: t } : null;
              })()}
              exportQuery={new URLSearchParams(
                Object.entries({ from, to, f: search.f, person: focus ? String(focus.id) : undefined }).filter((e): e is [string, string] => !!e[1]),
              ).toString()}
            />
          </>
        }
      />

      {/* The month calendar moved into a pop-over on the date range so the schedule itself starts at the top
          (look upgrade, Jake 2026-11-05; it was always showing beside the schedule from 2026-10-14). */}
      <div>
        <div className="min-w-0 print:hidden">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            {/* Two kinds of view, kept apart: who's working (orange) and the calendar (navy). */}
            {/* Phones get the two view groups as one menu, so they take one row instead of two (Jake, 2026-11-13). */}
            <details key={`views-${view}-${span}`} className="relative sm:hidden">
              <summary className="btn-secondary cursor-pointer list-none gap-1.5">
                <span className="sr-only">Change the view: </span>
                {crewOn ? `${VIEW_LABELS[view]} · ${span ? span[0].toUpperCase() + span.slice(1) : "Week"}` : VIEW_LABELS[view]}{" "}
                <span aria-hidden>▾</span>
              </summary>
              <div className="absolute left-0 z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                {VIEW_GROUPS.map((g) => (
                  <div key={g.label} className="mb-1 last:mb-0">
                    <p className="px-2 pt-1 pb-0.5 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{g.label}</p>
                    {g.views.map((v) => {
                      const { link, on } = viewButton(v);
                      return (
                        <Link
                          key={v}
                          href={link}
                          aria-current={on ? "true" : undefined}
                          className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${on ? g.on : "text-slate-700 hover:bg-slate-100"}`}
                        >
                          {VIEW_LABELS[v]}
                        </Link>
                      );
                    })}
                  </div>
                ))}
              </div>
            </details>
            <div className="hidden flex-wrap items-center gap-x-3 gap-y-2 sm:flex">
              {VIEW_GROUPS.map((g, i) => (
                <div key={g.label} className="flex items-center gap-3">
                  {i > 0 && <span className="hidden h-7 w-px bg-slate-300 sm:block" aria-hidden />}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">{g.label}</span>
                    <div className={`flex flex-wrap rounded-lg border bg-white p-0.5 ${g.border}`} role="tablist" aria-label={`${g.label} views`}>
                      {g.views.map((v) => {
                        const { link, on, hint } = viewButton(v);
                        return (
                          <Link
                            key={v}
                            href={link}
                            role="tab"
                            aria-selected={on}
                            title={hint}
                            className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-medium ${on ? g.on : "text-slate-600 hover:bg-slate-100"}`}
                          >
                            {VIEW_LABELS[v]}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {view === "timeline" ? (
              <form action="/schedule" className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="view" value="timeline" />
                {search.f && <input type="hidden" name="f" value={search.f} />}
                {focus && <input type="hidden" name="person" value={focus.id} />}
                <label className="text-sm">
                  <span className="label">Start date</span>
                  <input type="date" name="from" defaultValue={from} className="input" required />
                </label>
                <label className="text-sm">
                  <span className="label">End date</span>
                  <input type="date" name="to" defaultValue={addDays(to, -1)} className="input" required />
                </label>
                <button className="btn-secondary">Show</button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <details key={`${view}-${date}`} className="relative">
                  <summary className="btn-secondary cursor-pointer list-none gap-1.5">
                    <span className="sr-only">Pick a date: </span>
                    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden>
                      <rect x="3.5" y="5" width="13" height="11.5" rx="2" />
                      <path d="M3.5 9h13M7 3v3.5M13 3v3.5" />
                    </svg>
                    {toDate(date).toLocaleString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" })} <span aria-hidden>▾</span>
                  </summary>
                  <div className="absolute left-0 z-30 mt-2 w-72 sm:right-0 sm:left-auto">
                    <MiniCalendar
                      selected={date}
                      today={today()}
                      view={view}
                      f={search.f}
                      person={focus?.id}
                      span={CREW_VIEWS.includes(view) ? search.span : undefined}
                    />
                  </div>
                </details>
                <div className="flex items-center gap-1">
                  <Link
                    href={href({ date: shiftDate(view, date, -1, span) })}
                    className="btn-secondary max-sm:min-w-11 max-sm:justify-center"
                    aria-label="Previous"
                  >
                    ‹
                  </Link>
                  <Link href={href({ date: today() })} className="btn-secondary">
                    Today
                  </Link>
                  <Link
                    href={href({ date: shiftDate(view, date, 1, span) })}
                    className="btn-secondary max-sm:min-w-11 max-sm:justify-center"
                    aria-label="Next"
                  >
                    ›
                  </Link>
                </div>
              </div>
            )}
          </div>

          <div className="mb-6 flex flex-wrap items-start gap-3">
            <ShowFilter
              types={showTypes.map((t) => ({
                id: t.id,
                name: t.name,
                color: t.color,
                positions: t.positions.map(({ positionId, positionName }) => ({ positionId, positionName })),
              }))}
            />
            <PersonSearch
              people={people.map(({ id, firstName, lastName, photoVersion }) => ({ id, firstName, lastName, photoVersion }))}
              selected={focus && { id: focus.id, firstName: focus.firstName, lastName: focus.lastName, photoVersion: focus.photoVersion }}
            />
            {crew && bulkPositions.length > 0 && (editableShiftIds === null || editableShiftIds.length > 0) && (
              <span className="sm:ml-auto">
                <BulkEditButton />
              </span>
            )}
          </div>
        </div>

        <div className="min-w-0">
          {printNote.length > 0 && <p className="mb-3 hidden text-sm text-slate-600 print:block">{printNote.join(" · ")}</p>}
          {(view === "week" || view === "month" || view === "timeline") && (
            <p className="mb-3 hidden text-xs text-slate-500 sm:block print:hidden">Click a day to add a game.</p>
          )}
          {noShifts && view !== "day" && (
            <Empty>
              {focus.firstName} {focus.lastName} has no shifts in these dates.
            </Empty>
          )}
          {view === "day" && <DayView events={events} typeById={typeById} focused={!!focus} />}
          {view === "week" && <WeekView days={daysIn(from, to)} byDay={byDay} typeById={typeById} showId={showId} focused={!!focus} />}
          {view === "month" && (
            <MonthView days={daysIn(from, to)} month={date.slice(0, 7)} byDay={byDay} typeById={typeById} showId={showId} focused={!!focus} />
          )}
          <div className="hidden sm:block print:block">
            {view === "positions" &&
              crew &&
              !noShifts &&
              chunks.map((days) => {
                const inWeek = events.filter((e) => days.includes(dayKey(e.callTime)));
                return (
                  <ChunkHeading key={days[0]} days={days} month={span === "month"}>
                    <PositionView
                      days={days}
                      events={inWeek}
                      positions={crew[0]}
                      typeById={typeById}
                      // Pay totals only for people who handle payroll (security review, 2026-11-18): with one person in a
                      // position, its budget is that person's pay.
                      rateOf={can(viewer, "payroll") ? crew[2] : null}
                      canPick={canPick}
                      newGameTypes={newGameTypes}
                      games={inWeek.flatMap((e) => {
                        const ids = isAdmin(viewer) ? ("all" as const) : crew[0].filter((p) => canPick(e.showTypeId, p.id)).map((p) => p.id);
                        if (ids !== "all" && !ids.length) return [];
                        const type = typeById.get(e.showTypeId ?? -1)?.name;
                        const day = dayKey(e.callTime);
                        const weekday = toDate(day).toLocaleDateString(dateLocale(), {
                          weekday: "short",
                          month: "numeric",
                          day: "numeric",
                          timeZone: "UTC",
                        });
                        return [
                          {
                            id: e.id,
                            title: e.title,
                            day,
                            label: `${weekday} · ${e.title}${type ? ` (${type})` : ""}`,
                            showTypeId: e.showTypeId,
                            positionIds: ids,
                          },
                        ];
                      })}
                    />
                  </ChunkHeading>
                );
              })}
            {view === "employees" &&
              crew &&
              chunks.map((days) => (
                <ChunkHeading key={days[0]} days={days} month={span === "month"}>
                  <EmployeeView
                    days={days}
                    events={events.filter((e) => days.includes(dayKey(e.callTime)))}
                    people={focus ? [focus] : filter ? people.filter((p) => fitsFilter(p, filter)) : people}
                    typeById={typeById}
                    unavailable={crew[1]}
                    hideOpen={!!focus}
                    canPick={canPick}
                  />
                </ChunkHeading>
              ))}
          </div>
          {/* After the grid, so its buttons come first on the page. Phones get the day-by-day list instead of the wide week grid (Nov 27 list, Jake); tablets and up keep the grid. */}
          {(view === "positions" || view === "employees") && crew && !noShifts && (
            <div className="sm:hidden print:hidden">
              <p className="mb-2 text-xs text-slate-600">
                Showing the list on a phone. Turn your phone sideways or use a bigger screen for the grid.
              </p>
              <ListView
                days={daysIn(from, to)}
                events={focus ? events.filter((e) => e.shifts.some((s) => s.personId === focus.id)) : events}
                typeById={typeById}
                canPick={canPick}
              />
            </div>
          )}
          {view === "list" && !noShifts && <ListView days={daysIn(from, to)} events={events} typeById={typeById} canPick={canPick} />}
          {view === "timeline" && (
            <TimelineView
              days={daysIn(from, to)}
              events={events}
              showTypes={filter ? showTypes.filter((t) => filter.has(t.id)) : showTypes}
              focused={!!focus}
            />
          )}
        </div>
      </div>
    </BulkEditProvider>
  );
}

type TypeMap = Map<number, ShowType>;

/** Approved for one of a picked show type's picked positions at that show level. */
function fitsFilter(person: { levelKeys: string[] }, filter: ScheduleFilter) {
  return person.levelKeys.some((k) => {
    const [p, t] = k.split(":").map(Number);
    const positions = filter.get(t);
    return positions === "all" || (!!positions && positions.includes(p));
  });
}

/** With an employee picked, a game's crew line shows their own position and status instead of how full it is. */
function focusLine(event: EventWithShifts) {
  return event.shifts.map((s) => `${s.positionName} · ${STATUS_WORD[s.status]}`).join(", ");
}
const STATUS_WORD = { open: "open", offered: "not confirmed", confirmed: "confirmed", declined: "declined" } as const;

function newGameHref(day: string, showId?: number) {
  return `/events/new?date=${day}${showId ? `&show=${showId}` : ""}`;
}

/**
 * Fills a day's box so a click anywhere empty in it starts a new game on that
 * day. The box's own contents sit above it with pointer-events-none, and
 * their links turn pointer events back on.
 */
function AddGameArea({ day, showId, label }: { day: string; showId?: number; label: string }) {
  return (
    <Link
      href={newGameHref(day, showId)}
      aria-label={label}
      className="group absolute inset-0 flex items-end justify-end p-1.5 hover:bg-brand-light/50"
    >
      <span className="rounded-md bg-white/80 px-1.5 text-xs font-medium text-brand opacity-70 sm:opacity-0 sm:group-hover:opacity-100">+ Add</span>
    </Link>
  );
}

function DayView({ events, typeById, focused }: { events: EventWithShifts[]; typeById: TypeMap; focused?: boolean }) {
  if (!events.length) return <Empty>No games this day. Use + Add Game to add one.</Empty>;
  // Each show type's games together under its name (Jake, 2026-10-14).
  return (
    <div className="space-y-6">
      {byShowType(events, (e) => e.showTypeId ?? null, typeById).map(({ showTypeId, type: groupType, items }) => (
        <section key={showTypeId ?? "none"} className="space-y-3">
          <h2 className="px-1 text-sm">
            <ShowTypeHeading type={groupType} />
          </h2>
          {items.map((e) => {
            const type = typeById.get(e.showTypeId ?? -1);
            const c = coverage(e);
            return (
              <div key={e.id} className={`card border-l-4 p-4 ${showColor(type?.color).edge}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/events/${e.id}`} className="text-lg font-medium hover:underline">
                      {e.title}
                    </Link>
                    <p className="text-sm text-slate-600">
                      <span className="font-medium">Call Time:</span> {formatTime(e.callTime)}
                      <span className="mx-2 text-slate-300" aria-hidden>
                        |
                      </span>
                      <span className="font-medium">On Air:</span> {formatTime(e.startsAt)} – {formatTime(e.endsAt)}
                    </p>
                    {(e.venue || e.outlet) && <p className="text-sm text-slate-500">{[e.venue, e.outlet].filter(Boolean).join(" · ")}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <ShowTypeChip showType={type} />
                    {!focused && (
                      <span className="text-xs text-slate-500">
                        {c.confirmed}/{c.total} filled
                      </span>
                    )}
                  </div>
                </div>
                {e.shifts.length > 0 && (
                  <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-sm">
                    {e.shifts.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="text-slate-500">{s.positionName}</span>
                        <span className="flex items-center gap-2">
                          <span className={s.personName ? "" : "text-slate-500"}>{s.personName ?? "Unfilled"}</span>
                          {/* Someone called at a different time than the game's call time. */}
                          {s.startsAt !== e.callTime && (
                            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
                              Call {formatTime(s.startsAt)}
                            </span>
                          )}
                          {s.personId && <SeenEye seenAt={s.seenAt} className="text-slate-500" />}
                          <ShiftTag shift={s} />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

function WeekView({
  days,
  byDay,
  typeById,
  showId,
  focused,
}: {
  days: string[];
  byDay: Map<string, EventWithShifts[]>;
  typeById: TypeMap;
  showId?: number;
  focused?: boolean;
}) {
  const now = today();
  return (
    <div className="grid gap-3 lg:grid-cols-7 print:grid-cols-7 print:gap-1.5">
      {days.map((d) => {
        const list = byDay.get(d) ?? [];
        return (
          <div key={d} className="relative min-h-24 rounded-xl border border-slate-200 bg-white/60 p-2 lg:min-h-64 print:min-h-40">
            <AddGameArea day={d} showId={showId} label={`Add a game on ${formatDay(`${d} 00:00:00`)}`} />
            <div className="pointer-events-none relative space-y-2 pb-6 [&_a]:pointer-events-auto">
              <p className={`text-sm font-semibold ${d === now ? "text-accent" : "text-slate-600"}`}>{formatDay(`${d} 00:00:00`)}</p>
              {list.map((e) => (
                <WeekEvent key={e.id} event={e} showType={typeById.get(e.showTypeId ?? -1)} focused={focused} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A compact game block for the week grid: name, time, and how full the crew is. */
function WeekEvent({ event, showType, focused }: { event: EventWithShifts; showType?: ShowType; focused?: boolean }) {
  const c = coverage(event);
  const colors = showColor(showType?.color);
  return (
    <Link href={`/events/${event.id}`} className={`block rounded-lg px-2 py-1.5 text-xs ring-1 ring-inset hover:brightness-95 ${colors.chip}`}>
      <span className="block font-medium break-words">{event.title}</span>
      <span className="block">
        {formatTime(event.startsAt)} – {formatTime(event.endsAt)}
      </span>
      <span className="block">
        {focused ? (
          focusLine(event)
        ) : (
          <>
            {c.confirmed}/{c.total} filled
          </>
        )}
        {!focused && c.open > 0 && <span className="font-semibold text-amber-700"> · {c.open} open</span>}
        {!focused && event.shifts.some(isReleased) && (
          <span className="font-semibold text-violet-800"> · {event.shifts.filter(isReleased).length} released</span>
        )}
      </span>
    </Link>
  );
}

function MonthView({
  days,
  month,
  byDay,
  typeById,
  showId,
  focused,
}: {
  days: string[];
  month: string;
  byDay: Map<string, EventWithShifts[]>;
  typeById: TypeMap;
  showId?: number;
  focused?: boolean;
}) {
  const now = today();
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500">
        {weekdayHeaders().map((d) => (
          <div key={d} className="py-2">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          const inMonth = d.startsWith(month);
          return (
            <div
              key={d}
              className={`relative min-h-16 border-r border-b border-slate-100 sm:min-h-28 ${inMonth ? "" : "bg-slate-50/70 text-slate-500"}`}
            >
              <AddGameArea day={d} showId={showId} label={`Add a game on ${formatDay(`${d} 00:00:00`)}`} />
              <div className="pointer-events-none relative p-1 pb-6 sm:p-1.5 sm:pb-6 [&_a]:pointer-events-auto">
                <Link
                  href={`/schedule?view=day&date=${d}`}
                  className={`mb-1 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                    d === now ? "bg-accent font-semibold text-white" : "hover:bg-slate-100"
                  }`}
                >
                  {Number(d.slice(8))}
                </Link>
                <div className="space-y-1">
                  {list.map((e) => {
                    const type = typeById.get(e.showTypeId ?? -1);
                    const c = coverage(e);
                    return (
                      <Link
                        key={e.id}
                        href={`/events/${e.id}`}
                        title={`${e.title} · ${formatTime(e.callTime)} call${focused ? ` · ${focusLine(e)}` : ""}`}
                        className={`flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight hover:bg-slate-100 ${showColor(type?.color).chip} ring-0`}
                      >
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${showColor(type?.color).dot}`} />
                        <span className="hidden truncate sm:inline">
                          {formatTime(e.callTime)} {e.title}
                        </span>
                        {!focused && c.open > 0 && <span className="ml-auto hidden font-semibold text-amber-700 sm:inline">{c.open}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One lane per show type, one column per day, so the mix of shows over a stretch of dates reads at a glance. */
function TimelineView({ days, events, showTypes, focused }: { days: string[]; events: EventWithShifts[]; showTypes: ShowType[]; focused?: boolean }) {
  const lanes: { key: string; type: ShowType | null; events: EventWithShifts[] }[] = showTypes.map((t) => ({
    key: String(t.id),
    type: t,
    events: events.filter((e) => e.showTypeId === t.id),
  }));
  const untyped = events.filter((e) => !showTypes.some((t) => t.id === e.showTypeId));
  if (untyped.length) lanes.push({ key: "none", type: null, events: untyped });
  const now = today();
  const col = "8.5rem";

  return (
    <div className="card overflow-x-auto">
      <div className="grid min-w-max" style={{ gridTemplateColumns: `10rem repeat(${days.length}, ${col})` }}>
        <div className="sticky left-0 z-10 border-r border-b border-slate-200 bg-slate-50" />
        {days.map((d) => (
          <div
            key={d}
            className={`border-b border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium ${d === now ? "text-accent" : "text-slate-500"}`}
          >
            {formatDay(`${d} 00:00:00`)}
          </div>
        ))}
        {lanes.map((lane) => (
          <Lane key={lane.key} lane={lane} days={days} focused={focused} />
        ))}
      </div>
    </div>
  );
}

function Lane({ lane, days, focused }: { lane: { type: ShowType | null; events: EventWithShifts[] }; days: string[]; focused?: boolean }) {
  const label = (d: string) => `Add a ${lane.type?.name ?? ""} game on ${formatDay(`${d} 00:00:00`)}`.replace("a  game", "a game");
  const colors = showColor(lane.type?.color);
  return (
    <>
      <div className="sticky left-0 z-10 flex items-start gap-2 border-r border-b border-slate-200 bg-white px-3 py-3 text-sm font-medium">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${colors.dot}`} />
        {lane.type?.name ?? "No show type"}
      </div>
      {days.map((d) => (
        <div key={d} className="relative min-h-16 border-b border-slate-100">
          <AddGameArea day={d} showId={lane.type?.id} label={label(d)} />
          <div className="pointer-events-none relative space-y-1 p-1 pb-6 [&_a]:pointer-events-auto">
            {lane.events
              .filter((e) => dayKey(e.callTime) === d)
              .map((e) => {
                const c = coverage(e);
                return (
                  <Link
                    key={e.id}
                    href={`/events/${e.id}`}
                    className={`block rounded-md border-l-4 px-2 py-1 text-xs ring-1 ring-inset hover:brightness-95 ${colors.chip} ${colors.edge}`}
                  >
                    <span className="flex min-w-0 items-center gap-1">
                      <SportIcon sport={sportOf({ ...e, showTypeName: lane.type?.name })} className="h-3.5 w-3.5" />
                      <span className="truncate font-medium">{withoutSport(e.title, sportOf({ ...e, showTypeName: lane.type?.name }))}</span>
                    </span>
                    <span className="block opacity-80">
                      {formatTime(e.callTime)} call · {focused ? focusLine(e) : `${c.confirmed}/${c.total}`}
                    </span>
                  </Link>
                );
              })}
          </div>
        </div>
      ))}
    </>
  );
}

/** A week's heading over its grid when a crew view shows a month. */
function ChunkHeading({ days, month, children }: { days: string[]; month: boolean; children: React.ReactNode }) {
  if (!month) return <>{children}</>;
  return (
    <section className="mb-8">
      <h3 className="mb-2 text-sm font-semibold text-slate-600">
        Week of {formatShortDay(`${days[0]} 00:00:00`)} – {formatShortDay(`${days[days.length - 1]} 00:00:00`)}
      </h3>
      {children}
    </section>
  );
}
