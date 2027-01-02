import { cookies } from "next/headers";
import Link from "next/link";
import { deleteDocument, updateDashboard, uploadDocument } from "@/app/actions";
import { ClockCard } from "@/components/clock-card";
import { ForgotClockOut } from "@/components/forgot-clock-out";
import { ConfirmButton } from "@/components/confirm-button";
import { OpenShifts, ReleasedShiftBoard } from "@/components/open-shifts";
import { Polls } from "@/components/polls";
import { pollsFor, sendPollResults } from "@/lib/polls";
import { signInMethods } from "@/lib/auth";
import { isDemo } from "@/lib/demo-mode";
import { after } from "next/server";
import { ReleaseShift } from "@/components/release-shift";
import { SwapRequests, SwapShift } from "@/components/swap-shift";
import { swapItemsFor } from "@/lib/swaps";
import { availabilityDueFor } from "@/lib/availability-reminders";
import { CrewList } from "@/components/crew-list";
import { MatchupPreview } from "@/components/matchup-preview";
import { ShiftDetails } from "@/components/shift-details";
import { PositionChecklist } from "@/components/position-checklist";
import { ShowAtAGlance } from "@/components/show-at-a-glance";
import { ProductionBookCard } from "@/app/production-book-card";
import { glanceForShifts } from "@/lib/production-books";
import { checklistsForShifts } from "@/lib/checklists";
import { seesEarned } from "@/lib/earned";
import { ShiftMore } from "@/components/shift-more";
import { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } from "@/lib/shift-details";
import { sportOf } from "@/lib/matchup-sports";
import { SportIcon } from "@/components/sport-icon";
import { Credential, GameDayCard, nextGame } from "@/components/game-day";
import { BirthdayBanner, BirthdayCalendar, daysInMonth } from "@/components/birthdays";
import { wishesToday } from "@/lib/birthday-wishes";
import { SlackPanel } from "@/components/slack-panel";
import { MyTrainings } from "@/components/my-trainings";
import { FoldOnPhone } from "@/components/fold-on-phone";
import { slackFeeds } from "@/lib/slack";
import { loadForecast, weatherAt } from "@/lib/weather";
import { dashboardDepartment, gameDayContact, getBranding, weatherEnabled } from "@/lib/settings";
import { features } from "@/lib/features";
import { Avatar, Empty, PageHeader, SectionTitle, ShowTypeChip, Tally } from "@/components/ui";
import { showColor } from "@/lib/show-colors";
import { NO_POSITION_COLOR, positionColors } from "@/lib/position-colors";
import {
  anniversariesWithin,
  coverage,
  birthdaysWithin,
  hourLimitFor,
  isPublishedGame,
  clockState,
  type ClockState,
  listDocuments,
  listEvents,
  listPositions,
  listShowTypes,
  markShiftsSeen,
  myRecentPunches,
  openShiftsFor,
  type OpenShiftOffer,
  openShiftsSoon,
  upcomingShiftsFor,
  workingOn,
} from "@/lib/data";
import { ADMIN_WIDGETS, parsePrefs, PREFS_COOKIE, WIDGETS, type WidgetId } from "@/lib/dashboard-prefs";
import { closeToHourLimits, idleStaff } from "@/lib/data/staff-watch";
import { CloseToLimitsPanel, IdlePanel } from "@/components/staff-watch";
import { HoursThisWeek } from "@/components/hours-this-week";
import { GameDayHelp } from "@/components/game-day-help";
import { semesterWrap, wrapTerm } from "@/lib/semester-wrap";
import { lateOpenAfter, lateOpensBefore } from "@/lib/clock";
import { tardiesInTerm } from "@/lib/data/attendance";
import { tardyWarnAt } from "@/lib/tardies";
import { rules, tooLateToRelease } from "@/lib/rules";
import { addDays, addMinutes, formatDay, formatShortDay, formatTime, nowLocal, today, weekStart } from "@/lib/time";
import { isAdmin, previewViewer, requirePage, type Viewer } from "@/lib/permissions";
import { SeeWhatTheySee } from "@/components/see-what-they-see";
import { ViewAs } from "@/components/view-as";
import { audit } from "@/lib/audit";

/** The birthday banner shows coworkers by first name and last initial (privacy page, Birthdays). */
const shortName = <T extends { firstName: string; lastName: string; name: string }>(b: T): T => ({
  ...b,
  lastName: `${b.lastName.slice(0, 1)}.`,
  name: `${b.firstName} ${b.lastName.slice(0, 1)}.`,
});

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ bmonth?: string; as?: string }> }) {
  const me = await requirePage("employee");
  const { bmonth, as } = await searchParams;
  // See What They See (Jake, 2026-11-26): an administrator's read-only look at someone's Dashboard. Nothing on it
  // can be clicked, and anything the page does still runs as the administrator, never as the person.
  const target = as ? await previewViewer(Number(as)) : null;
  if (!target)
    return (
      <>
        {isAdmin(me) && <ViewAs meId={me.id} />}
        <Dashboard viewer={me} bmonth={bmonth} />
      </>
    );
  await audit("staff.see_what_they_see", `Saw ${target.name}'s Dashboard as they see it (read-only).`, { personId: target.id });
  return (
    <SeeWhatTheySee person={target}>
      <Dashboard viewer={target} bmonth={bmonth} preview />
    </SeeWhatTheySee>
  );
}

async function Dashboard({ viewer, bmonth, preview = false }: { viewer: Viewer; bmonth?: string; preview?: boolean }) {
  const day = today();
  const [clock, offers, birthdaysToday, polls, signIn, late] = await Promise.all([
    clockState(viewer.id, nowLocal()),
    openShiftsFor(viewer.id, nowLocal()),
    // Coworkers' birthdays only when they turned on Show My Birthday; your own greeting either way.
    features().birthdays ? birthdaysWithin(day, 1, { shownOnly: true, alsoId: viewer.id }).then((list) => list.map(shortName)) : [],
    pollsFor(viewer.id, isAdmin(viewer) ? "admin" : viewer.role === "scheduler" ? "scheduler" : "employee"),
    isDemo() ? null : signInMethods(viewer.id),
    features().clockIn ? tardiesInTerm(viewer.id, day) : null,
  ]);
  // A poll that closed since the last reminder run gets its results out now, after the page is sent.
  after(() => sendPollResults().catch((e) => console.error("Poll results failed:", e)));
  const canPoll = isAdmin(viewer) || viewer.role === "scheduler";
  const pollPositions = canPoll ? (await listPositions()).map((p) => ({ id: p.id, name: p.name })) : [];
  const pollsPanel = <Polls polls={polls} canStart={canPoll} positions={pollPositions} now={nowLocal()} />;
  const notices = (
    <>
      {/* People who signed in before passwords existed (Jake, 2026-10-21) get asked here instead. */}
      {signIn && !signIn.hasPassword && (
        <Link
          href="/set-password?next=/"
          className="card mb-4 flex items-center justify-between gap-3 border-l-4 border-l-brand p-4 text-sm hover:bg-slate-50"
        >
          <span>
            <span className="font-semibold">Sign in faster next time</span>
            <span className="block text-slate-500">Make a password and turn on Face ID, so you don&apos;t have to wait for an emailed code.</span>
          </span>
          <span className="btn-primary shrink-0">Make a Password</span>
        </Link>
      )}
      {/* Their own count before the warning, so a warning is never a surprise (walkthrough, Dec 21; Jake: build every employee feature). */}
      {late && late.tardies.length > 0 && late.tardies.length < tardyWarnAt() && (
        <p role="status" className="card mb-4 border-l-4 border-l-slate-300 p-3 text-sm text-slate-600">
          <span className="font-semibold text-slate-800">
            Late {late.tardies.length} of {tardyWarnAt()} times in {late.term.label}.
          </span>{" "}
          At {tardyWarnAt()} you and your supervisors get a warning. Last time: {formatShortDay(late.tardies.at(-1)!.clockIn)},{" "}
          {late.tardies.at(-1)!.minutes} min after call time.
        </p>
      )}
      {/* At 3 tardies in a semester the employee sees this until the semester ends (Jake, 2026-11-13). */}
      {late && late.tardies.length >= tardyWarnAt() && (
        <div role="status" className="card mb-4 border-l-4 border-l-amber-400 p-4 text-sm">
          <p className="font-semibold">
            You&apos;ve been late {late.tardies.length} times in {late.term.label}
          </p>
          <p className="text-slate-600">
            Clocking in {rules().lateReportFrom}
            {rules().lateReportTo === null ? " or more" : ` to ${rules().lateReportTo}`} minutes after call time counts as late. Please plan to arrive
            on time. Last time: {formatShortDay(late.tardies.at(-1)!.clockIn)}, {late.tardies.at(-1)!.minutes} min late.
          </p>
        </div>
      )}
    </>
  );
  const birthday = features().birthdays && (
    <BirthdayBanner today={birthdaysToday} meId={viewer.id} wishes={birthdaysToday.length ? await wishesToday(viewer.id, day) : undefined} />
  );
  // The month the birthday calendar shows: this month unless its arrows picked another.
  const month = bmonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(bmonth) ? bmonth : day.slice(0, 7);
  if (viewer.role === "employee")
    return (
      <EmployeeHome me={viewer} clock={clock} offers={offers} day={day} notices={notices} birthday={birthday} polls={pollsPanel} preview={preview} />
    );
  const [cookieJar, weatherOn, dept] = await Promise.all([cookies(), weatherEnabled(), dashboardDepartment()]);
  const ownLayout = !!cookieJar.get(PREFS_COOKIE)?.value;
  const saved = parsePrefs(cookieJar.get(PREFS_COOKIE)?.value, dept.start);
  // Weather and Slack can be turned off for everyone in Admin settings › Integration (Jake, 2026-10-15).
  const off = new Set<WidgetId>([
    ...(weatherOn ? [] : ["weather" as const]),
    ...(features().slack ? [] : ["slack" as const]),
    ...(features().birthdays ? [] : ["birthdays" as const]),
    ...dept.off,
    // Close to Hour Limits and No Shift in 2+ Weeks are for administrators (Jake, 2026-11-13).
    ...(isAdmin(viewer) ? [] : ADMIN_WIDGETS),
    ...(features().hourLimits ? [] : ["hourlimits" as const]),
  ]);
  const prefs = { ...saved, order: saved.order.filter((id) => !off.has(id)) };
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id));

  const panels: Record<WidgetId, () => Promise<React.ReactNode>> = {
    working: () => WorkingToday(day),
    events: () => UpcomingEvents(day),
    weather: () => GameDayWeather(day),
    birthdays: () => Birthdays(day, month),
    anniversaries: () => Anniversaries(day),
    open: () => OpenPositions(day),
    files: () => SharedFiles(isAdmin(viewer)),
    // Nothing at all for schedulers while Slack isn't connected; administrators get one line to connect it.
    slack: async () => {
      const feeds = await slackFeeds();
      return feeds || isAdmin(viewer) ? <SlackPanel feeds={feeds} admin={isAdmin(viewer)} /> : null;
    },
    hourlimits: async () => <CloseToLimitsPanel rows={await closeToHourLimits(day)} weekOf={weekStart(day)} />,
    idle: async () => <IdlePanel rows={await idleStaff(day)} day={day} />,
  };
  const rendered = await Promise.all(visible.map((id) => panels[id]()));
  const customize = (
    <details className="group relative print:hidden">
      <summary className="btn-secondary btn-sm cursor-pointer list-none">Customize</summary>
      <div className="card absolute left-0 z-30 mt-2 w-[min(28rem,calc(100vw-2rem))] p-2 shadow-lg max-sm:fixed max-sm:inset-x-4 max-sm:top-24 max-sm:w-auto">
        <p className="px-2 pt-1 pb-2 text-xs text-slate-500">Choose what you see and the order. Saved on this device.</p>
        <form action={updateDashboard}>
          <ul>
            {prefs.order.map((id, i) => {
              const label = WIDGETS.find((w) => w.id === id)!.label;
              const shown = !prefs.hidden.includes(id);
              return (
                <li key={id} className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-slate-50">
                  <button
                    name="op"
                    value={`toggle:${id}`}
                    role="switch"
                    aria-checked={shown}
                    aria-label={`Show ${label}`}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${shown ? "bg-brand" : "bg-slate-300"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${shown ? "left-5.5" : "left-0.5"}`} />
                  </button>
                  <span className={`min-w-0 flex-1 truncate text-sm ${shown ? "" : "text-slate-500"}`}>{label}</span>
                  <button name="op" value={`up:${id}`} disabled={i === 0} className={MOVE_BUTTON} aria-label={`Move ${label} up`}>
                    <svg
                      viewBox="0 0 20 20"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M5 12.5l5-5 5 5" />
                    </svg>
                  </button>
                  <button
                    name="op"
                    value={`down:${id}`}
                    disabled={i === prefs.order.length - 1}
                    className={MOVE_BUTTON}
                    aria-label={`Move ${label} down`}
                  >
                    <svg
                      viewBox="0 0 20 20"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M5 7.5l5 5 5-5" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2 border-t border-slate-100 px-2 pt-2 pb-1">
            {ownLayout && (
              <button name="op" value="reset" className="btn-secondary text-xs">
                Use the Starting Layout
              </button>
            )}
            {isAdmin(viewer) && (
              <button name="op" value="everyone" className="btn-secondary text-xs">
                Make This Everyone&apos;s Starting Layout
              </button>
            )}
          </div>
        </form>
        {isAdmin(viewer) && (
          <p className="px-2 pt-1 pb-1 text-xs text-slate-500">
            The starting layout is what people see until they customize their own. Hide a panel for everyone in Admin settings › Customization.
          </p>
        )}
      </div>
    </details>
  );

  const firstShown = visible.findIndex((_, i) => rendered[i] !== null);

  return (
    <>
      {/* Customize sits beside the title (Jake, 2026-11-03); its panel drops down over the page. */}
      <PageHeader title="Dashboard" subtitle={formatDay(`${day} 00:00:00`)} beside={customize} />
      {notices}
      {birthday}
      {await NextGameAndClock(day, viewer.id, clock)}
      <MyTrainings viewer={viewer} day={day} />
      <OpenShifts offers={offers} />
      {pollsPanel}
      <ProductionBookCard viewer={viewer} day={day} />

      {visible.length === 0 && <Empty>Every panel is hidden. Use Customize at the top to turn some back on.</Empty>}
      <div className="space-y-8">
        {/* A panel with nothing to show today (Game Day Weather with no game) is left out. */}
        {/* On phones only the first panel starts open, so the Dashboard is a few screens long instead of
            seven (Jake, 2026-11-13). FoldOnPhone closes the rest on phones; wider screens keep them all open. */}
        {visible.map(
          (id, i) =>
            rendered[i] !== null && (
              <section key={id} id={id} className="scroll-mt-4">
                <details open data-fold={i === firstShown ? undefined : ""} className="group/fold">
                  <summary className="mb-3 flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                    <SectionTitle icon={WIDGET_ICONS[id]}>{WIDGETS.find((w) => w.id === id)!.label}</SectionTitle>
                    <svg
                      viewBox="0 0 20 20"
                      className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-open/fold:rotate-180"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      aria-hidden
                    >
                      <path d="m5 8 5 5 5-5" />
                    </svg>
                  </summary>
                  {rendered[i]}
                </details>
              </section>
            ),
        )}
        <FoldOnPhone />
      </div>
    </>
  );
}

/**
 * Today's crew grouped by show type, then by position, in the Schedule's
 * orders (Jake, 2026-10-15): show types alphabetical, positions alphabetical
 * with EIC - Field before E2.
 */
async function WorkingToday(day: string) {
  const [rows, showTypes, positions] = await Promise.all([workingOn(day), listShowTypes(), listPositions()]);
  if (!rows.length) return <Empty compact>No one is scheduled today.</Empty>;
  const colors = positionColors(positions);
  const rank = new Map(showTypes.map((t, i) => [t.id, i]));
  const rankOf = (id: number | null) => (id == null ? showTypes.length : (rank.get(id) ?? showTypes.length));
  // Stable sort keeps the position order (and start times) from workingOn within each show type.
  const sorted = [...rows].sort((a, b) => rankOf(a.showTypeId) - rankOf(b.showTypeId));
  const sections: {
    type?: (typeof showTypes)[number];
    key: string;
    count: number;
    groups: { positionId: number; positionName: string; rows: typeof rows }[];
  }[] = [];
  for (const r of sorted) {
    const key = String(r.showTypeId ?? "none");
    let section = sections.at(-1);
    if (section?.key !== key) {
      section = { type: showTypes.find((t) => t.id === r.showTypeId), key, count: 0, groups: [] };
      sections.push(section);
    }
    section.count++;
    const last = section.groups.at(-1);
    if (last?.positionId === r.positionId) last.rows.push(r);
    else section.groups.push({ positionId: r.positionId, positionName: r.positionName, rows: [r] });
  }
  return (
    <div className="space-y-4">
      {sections.map((sec) => {
        // One game under this show type: name it once in the header, not under every person (walkthrough, 2026-11-13).
        const all = sec.groups.flatMap((g) => g.rows);
        const one = all.every((r) => r.eventId === all[0].eventId) ? all[0] : null;
        return (
          <div key={sec.key} className="card overflow-hidden">
            <h3 className="flex flex-wrap items-center gap-x-2 border-b border-slate-200 bg-slate-100 px-4 py-2 text-sm">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${showColor(sec.type?.color).dot}`} aria-hidden />
              <span className="font-semibold">{sec.type?.name ?? "No show type"}</span>
              {one && (
                <Link href={`/events/${one.eventId}`} className="min-w-0 truncate text-slate-700 hover:underline">
                  · {one.title}
                </Link>
              )}
              <span className="text-xs text-slate-500 time">
                {sec.count} {sec.count === 1 ? "person" : "people"}
              </span>
            </h3>
            {sec.groups.map((g) => (
              <section
                key={g.positionId}
                aria-label={`${sec.type?.name ?? "No show type"}: ${g.positionName}`}
                className="border-b border-slate-100 last:border-b-0"
              >
                <h4
                  className={`flex items-center justify-between border-l-4 px-4 py-2 text-sm font-semibold ${(colors.get(g.positionId) ?? NO_POSITION_COLOR).head}`}
                >
                  {g.positionName}
                  <span
                    className={`min-w-6 rounded-full px-2 text-center text-xs leading-5 font-semibold time ${(colors.get(g.positionId) ?? NO_POSITION_COLOR).count}`}
                  >
                    {g.rows.length}
                  </span>
                </h4>
                <ul className="divide-y divide-slate-100">
                  {g.rows.map((r) => (
                    <li key={r.shiftId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                      <div>
                        <Link href={`/staff/${r.personId}`} className="font-medium hover:underline">
                          {r.name}
                        </Link>
                        {!one && (
                          <p className="text-slate-500">
                            <Link href={`/events/${r.eventId}`} className="hover:underline">
                              {r.title}
                            </Link>
                          </p>
                        )}
                      </div>
                      <span className="text-slate-600 time">
                        {formatTime(r.startsAt)} – {formatTime(r.endsAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The next game as the Dashboard's Game Day card (Jake, 2026-11-02), and the time clock. While someone is on the
 * clock, the two share one dark control strip: the game on the left, their clock on the right (look upgrade, Jake 2026-11-05).
 */
async function NextGameAndClock(day: string, meId: number, clock: Awaited<ReturnType<typeof clockState>>) {
  const [events, showTypes] = await Promise.all([listEvents(day, addDays(day, 14)), listShowTypes()]);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  const now = nowLocal();
  const game = nextGame(events, typeById, now);
  const showClock = features().clockIn && (clock.open || clock.shift || clock.anytime.length > 0);
  if (game && showClock && clock.open)
    return (
      <div className="gameday mb-6 grid overflow-hidden rounded-xl shadow-sm lg:grid-cols-24">
        <div className="lg:col-span-14">
          <GameDayCard event={game} showType={typeById.get(game.showTypeId ?? -1)} meId={meId} now={now} bare />
        </div>
        <div className="border-t border-[rgb(255_255_255/0.14)] lg:col-span-10 lg:border-t-0 lg:border-l">
          <ClockCard state={clock} bare />
        </div>
      </div>
    );
  return (
    <>
      {game && <GameDayCard event={game} showType={typeById.get(game.showTypeId ?? -1)} meId={meId} now={now} />}
      {showClock && <ClockCard state={clock} />}
    </>
  );
}

/**
 * The next 7 days laid out like Who's Working Today (Jake, 2026-11-03): a card per day with a navy heading,
 * then each event with its show type's color, Call and Air times, and how much of the crew is confirmed.
 */
async function UpcomingEvents(day: string) {
  const [events, showTypes] = await Promise.all([listEvents(day, addDays(day, 7)), listShowTypes()]);
  if (!events.length) return <Empty compact>No events in the next week.</Empty>;
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  const days: { on: string; events: typeof events }[] = [];
  for (const e of [...events].sort((a, b) => a.callTime.localeCompare(b.callTime))) {
    const on = e.callTime.slice(0, 10);
    const last = days.at(-1);
    if (last?.on === on) last.events.push(e);
    else days.push({ on, events: [e] });
  }
  return (
    <div className="space-y-4">
      {days.map((d) => (
        <div key={d.on} className="card overflow-hidden">
          <h3 className="flex items-center gap-2 bg-brand px-4 py-2 text-sm text-white">
            <span className="font-display text-base font-bold tracking-wide uppercase">{when(d.on, day)}</span>
            <span className="text-xs text-white/75 time">
              {d.events.length} {d.events.length === 1 ? "event" : "events"}
            </span>
          </h3>
          <ul className="divide-y divide-slate-100">
            {d.events.map((e) => {
              const type = typeById.get(e.showTypeId ?? -1);
              const c = coverage(e);
              return (
                <li key={e.id} className={`border-l-4 ${showColor(type?.color).edge}`}>
                  <Link
                    href={`/events/${e.id}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm hover:bg-slate-50"
                  >
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-2 font-medium">
                        <SportIcon sport={sportOf({ ...e, showTypeName: type?.name })} className="h-4 w-4 shrink-0 text-slate-500" />
                        <span className="truncate">{e.title}</span>
                      </span>
                      <span className="block truncate text-slate-500">{[type?.name, e.venue, e.outlet].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-slate-600 time">
                        Call {formatTime(e.callTime)} · Air {formatTime(e.startsAt)}
                      </span>
                      {c.total > 0 && (
                        <span className={`tally ${c.confirmed >= c.total ? "tally-ready" : "tally-wait"} mt-1 !font-medium text-slate-600`}>
                          {c.confirmed}/{c.total} filled
                          {c.open > 0 && ` · ${c.open} empty`}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Today's forecast, only on a day with a game (Jake, 2026-10-15): the day's
 * high, low and rain chance, and each game's weather at game time (on air).
 * On days without a game the panel is left off the Dashboard.
 */
async function GameDayWeather(day: string) {
  // Unpublished games stay off the weather panel for everyone (Nov 30 list, Jake).
  const games = (await listEvents(day, addDays(day, 1))).filter(isPublishedGame);
  if (!games.length) return null;
  const forecast = await loadForecast();
  if (!forecast) return <Empty compact>The weather forecast isn&apos;t available right now. Try again in a few minutes.</Empty>;
  const d = forecast.days.find((f) => f.day === day);
  return (
    <div className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
      {d && (
        <div className="flex shrink-0 items-center gap-3 sm:w-56">
          <span className="text-4xl" aria-hidden>
            {d.icon}
          </span>
          <div className="min-w-0">
            <p className="text-sm time">
              {d.high != null && <span className="text-2xl font-semibold">{d.high}°</span>}
              {d.low != null && (
                <span className={d.high != null ? "text-slate-500" : "text-2xl font-semibold"}>
                  {d.high != null ? ` / ${d.low}°` : `Low ${d.low}°`}
                </span>
              )}
            </p>
            <p className="text-sm text-slate-600">{d.forecast}</p>
            {d.rain != null && d.rain > 0 && <p className="text-sm text-sky-700">{d.rain}% chance of rain</p>}
          </div>
        </div>
      )}
      <ul className="min-w-0 flex-1 divide-y divide-slate-100 sm:border-l sm:border-slate-100 sm:pl-4">
        {games.map((e) => {
          const w = weatherAt(forecast.hours, e.startsAt);
          return (
            <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm first:pt-0 last:pb-0">
              <span className="min-w-0">
                <Link href={`/events/${e.id}`} className="font-medium hover:underline">
                  {e.title}
                </Link>
                <span className="text-slate-500"> · Game {formatTime(e.startsAt)}</span>
              </span>
              {/* Once a game has started there's no hourly forecast left for it. */}
              {w && (
                <span className="text-slate-700" title={w.forecast}>
                  {w.icon} {w.temp}°{w.rain ? `, ${w.rain}% rain` : ""}
                  {w.wind ? `, wind ${w.wind}` : ""}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The weather at game time (on air), on the employee home (Jake, 2026-10-14). */
function ShiftWeather({ w }: { w: ReturnType<typeof weatherAt> }) {
  if (!w) return null;
  return (
    <p className="text-slate-500" title={w.forecast}>
      {w.icon} {w.temp}° at game time{w.rain ? `, ${w.rain}% rain` : ""}
    </p>
  );
}

function when(on: string, day: string) {
  return on === day ? "Today" : formatDay(`${on} 00:00:00`);
}

/** The birthday calendar, for administrators and schedulers: only people who turned on Show My Birthday. */
async function Birthdays(day: string, month: string) {
  return <BirthdayCalendar list={await birthdaysWithin(`${month}-01`, daysInMonth(month), { shownOnly: true })} month={month} day={day} />;
}

async function Anniversaries(day: string) {
  const list = await anniversariesWithin(day, 7);
  if (!list.length) return <Empty compact>No work anniversaries in the next 7 days.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {list.map((a) => (
        <li key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
          <Avatar person={a} size={32} />
          <span className="flex-1">
            <Link href={`/staff/${a.id}`} className="font-medium hover:underline">
              {a.name}
            </Link>
            <span className="block text-slate-500">
              {a.years} {a.years === 1 ? "year" : "years"} in the department
            </span>
          </span>
          <span className={a.on === day ? "font-semibold text-accent" : "text-slate-500"}>{when(a.on, day)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Each Dashboard panel's heading icon. */
const WIDGET_ICONS: Record<WidgetId, Parameters<typeof SectionTitle>[0]["icon"]> = {
  working: "people",
  events: "calendar",
  weather: "weather",
  birthdays: "cake",
  anniversaries: "star",
  open: "open",
  files: "file",
  slack: "chat",
  hourlimits: "clock",
  idle: "idle",
};

/** Customize dashboard's move up / move down buttons: bordered and in brand color so they're easy to spot and tap. */
const MOVE_BUTTON =
  "tap flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-brand shadow-sm hover:border-brand hover:bg-brand hover:text-white disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-300 disabled:shadow-none";

async function OpenPositions(day: string) {
  const list = await openShiftsSoon(day, 21);
  if (!list.length) return <Empty compact>No open shifts posted for the next 3 weeks.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {list.map(({ event, open }) => (
        <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
          <div>
            <Link href={`/events/${event.id}`} className="font-medium hover:underline">
              {event.title}
            </Link>
            <p className="text-slate-500">{formatShortDay(event.callTime)}</p>
          </div>
          <span className="text-amber-700">
            {open.length} open: {[...new Set(open.map((s) => s.positionName))].join(", ")}
            {open.some((s) => !s.publishedAt) && <span className="ml-1 text-xs text-slate-500">(not published yet)</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileKind(name: string) {
  return (name.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "FILE";
}

async function SharedFiles(admin: boolean) {
  const docs = await listDocuments();
  return (
    <div className="card">
      {docs.length ? (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-xs font-bold text-brand">
                {fileKind(d.fileName)}
              </span>
              <a href={`/files/${d.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1">
                <span className="block truncate font-medium hover:underline">{d.title}</span>
                <span className="block text-xs text-slate-500">
                  {fileSize(d.size)} · Added {formatShortDay(d.uploadedAt)}
                </span>
              </a>
              {admin && (
                <form action={deleteDocument}>
                  <input type="hidden" name="id" value={d.id} />
                  <ConfirmButton message={`Remove "${d.title}" for everyone?`} className="-my-1 py-1 text-xs text-slate-500 hover:text-red-600">
                    Remove
                  </ConfirmButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-4 text-sm text-slate-500">No shared files yet.</p>
      )}
      <details className={`border-t border-slate-100 ${admin ? "" : "hidden"}`}>
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-brand">Add a file</summary>
        <form action={uploadDocument} className="flex flex-wrap items-end gap-2 px-4 pb-4">
          <label className="min-w-48 flex-1">
            <span className="label">Title</span>
            <input name="title" placeholder="e.g. Crew handbook 2026" className="input" />
          </label>
          <label className="min-w-48 flex-1">
            <span className="label">File (up to 10 MB)</span>
            <input
              type="file"
              name="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.docx,.xlsx,.pptx,.txt,.csv"
              required
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand"
            />
          </label>
          <button className="btn-primary">Upload</button>
        </form>
      </details>
    </div>
  );
}

/**
 * An employee's dashboard: the time clock, their next few shifts, then Game Day
 * Weather, Birthdays, Shared Files and Slack (Jake, 2026-10-14), with the Released Shift Board after any
 * open shifts (Jake, 2026-11-20).
 */
async function EmployeeHome({
  me,
  clock,
  offers,
  day,
  notices,
  birthday,
  polls,
  preview,
}: {
  me: Viewer;
  clock: ClockState;
  offers: OpenShiftOffer[];
  day: string;
  notices: React.ReactNode;
  birthday: React.ReactNode;
  polls: React.ReactNode;
  /** See What They See: an administrator is looking, so shifts aren't marked seen. */
  preview?: boolean;
}) {
  const [weatherSetting, { off }] = await Promise.all([weatherEnabled(), dashboardDepartment()]);
  // Panels an administrator hid for everyone (Admin settings › Customization, Jake 2026-11-01) are left out.
  const shown = (id: WidgetId) => !off.includes(id);
  const weatherOn = weatherSetting && shown("weather");
  const [all, slack, forecast, weather, birthdays, files, swaps, detailTemplates, hours, contact, types] = await Promise.all([
    upcomingShiftsFor(me.id, day, { publishedOnly: true }),
    features().slack && shown("slack") ? slackFeeds() : null,
    weatherSetting ? loadForecast() : null,
    weatherOn ? GameDayWeather(day) : null,
    // No birthday calendar for crew (security review, 2026-11-18): coworkers' birthdays show only in the banner, on the day.
    null,
    shown("files") ? SharedFiles(false) : null,
    swapItemsFor(me.id),
    listShiftDetailTemplates(),
    hourLimitFor(me, day),
    gameDayContact(),
    listShowTypes(),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  // The next availability due date, when they haven't put theirs in (Dec 1 list, Jake: say it clearly everywhere).
  const availabilityDue = await availabilityDueFor(me, day);
  const cutoff = rules().releaseCutoff;
  // Semester Wrap (Jake, 2026-11-17): from 3 weeks before a semester ends to 4 weeks after, once they've worked a game.
  const wrapFor = wrapTerm(day);
  const wrap = wrapFor ? await semesterWrap(me.id, wrapFor, nowLocal()) : null;
  // Ended shifts drop off Upcoming Shifts right away; they're under Past Shifts on My Schedule (Nov 27 list, Jake).
  const shifts = all.filter((s) => s.endsAt > nowLocal()).slice(0, 5);
  // Opening the Dashboard counts as seeing the shifts on it, so the scheduler gets the eye (Jake, 2026-11-13).
  // Before, only the My schedule link did this.
  const unseen = shifts.filter((s) => !s.seenAt).map((s) => s.id);
  if (unseen.length && !preview) await markShiftsSeen(me.id, day, nowLocal(), unseen);
  const ownDetails = await gameShiftDetails(shifts.map((s) => s.eventId));
  const detailsOf = (s: (typeof shifts)[number]) => shiftDetailsFor(detailTemplates, s, ownDetails.get(s.eventId));
  // Position Checklists (Jake, 2026-12-08), when an administrator has turned them on; not in an administrator's preview.
  const checklists = preview ? new Map() : await checklistsForShifts(shifts, me.id);
  const checklistOf = (s: (typeof shifts)[number]) =>
    checklists.get(s.id) ? <PositionChecklist shiftId={s.id} data={checklists.get(s.id)!} label={`${s.title} · ${s.positionName}`} /> : null;
  // Show at a Glance from the game's production book (Jake, 2026-12-09), when an administrator has turned Production Books on.
  const glances = preview ? new Map() : await glanceForShifts(shifts, me.id);
  const glanceOf = (s: (typeof shifts)[number]) => (glances.get(s.id) ? <ShowAtAGlance data={glances.get(s.id)!} label={s.title} /> : null);
  const now = nowLocal();
  const recentPunches = features().clockIn && !preview ? await myRecentPunches(me.id, day) : [];
  // Their next shift that isn't over, as a credential at the top (Jake, 2026-11-02).
  const next = all.find((s) => s.endsAt > now);
  // Game-day help (Jake, 2026-11-17): from 3 hours before their shift until they clock in for it.
  const helpFor = features().clockIn ? all.find((s) => s.id === clock.shift?.id && !clock.open) : next;
  const help =
    helpFor && now >= addMinutes(helpFor.startsAt, -lateOpensBefore()) && now <= addMinutes(helpFor.startsAt, lateOpenAfter()) ? helpFor : null;
  const { departmentName, logoUrl } = await getBranding();
  const panel = (id: string, title: string, body: React.ReactNode) =>
    body !== null && (
      <section id={id} className="mt-8 scroll-mt-4">
        <div className="mb-3">
          <SectionTitle icon={WIDGET_ICONS[id as WidgetId]}>{title}</SectionTitle>
        </div>
        {body}
      </section>
    );
  const runningLate = help && <GameDayHelp shift={help} contact={contact && { name: contact.firstName, phone: contact.phone }} inline />;
  // Card order (fresh-eyes review, Jake 2026-11-26): the next shift and the clock, then what's waiting on them (swaps,
  // released and open shifts), their upcoming shifts, then polls, birthdays, weather and files.
  return (
    <div className="mx-auto">
      <PageHeader title={`Hi, ${me.firstName}`} subtitle={formatDay(`${day} 00:00:00`)} />
      {/* Next shift first, then the clock (look upgrade, Jake 2026-11-05). On a laptop the clock sits beside the pass;
          on a phone the pass is a smaller version (Jake, 2026-11-26), and the clock comes first once it can be used. */}
      <div className="mb-2 flex flex-col lg:mb-6 lg:grid lg:grid-cols-24 lg:items-start lg:gap-6">
        {next && (
          <div className="lg:col-span-9">
            <Credential shift={next} now={now} department={departmentName} logoUrl={logoUrl} person={me} />
          </div>
        )}
        {features().clockIn && (
          <div className={`lg:col-span-15 ${clock.open || clock.shift?.canClockIn ? "-order-1 lg:order-none" : ""}`}>
            {/* Running Late sits in the clock card, beside Clock In (Jake, 2026-11-26). */}
            <ClockCard state={clock} extra={runningLate || undefined} />
            {/* Forgot to Clock Out: a request for an administrator to set the time they left (walkthrough build, Dec 21). */}
            {!preview && <ForgotClockOut punches={recentPunches} now={now} />}
          </div>
        )}
      </div>
      {!features().clockIn && help && <GameDayHelp shift={help} contact={contact && { name: contact.firstName, phone: contact.phone }} />}
      {notices}
      {availabilityDue && !availabilityDue.done && (
        <Link
          href="/availability"
          className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100"
        >
          <span className="font-semibold">
            {availabilityDue.monthName} availability is due by the end of the day on {availabilityDue.dueText} ({availabilityDue.countdown}).
          </span>
          <span>Add the times you can&rsquo;t work, or skip it if you can work any time.</span>
          <span className="font-semibold underline underline-offset-2">Open Availability ›</span>
        </Link>
      )}
      {features().earningsDashboard && seesEarned(me) && (
        <Link
          href="/earned"
          className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm hover:bg-slate-50"
        >
          <span className="font-semibold">What I&rsquo;ve Earned</span>
          <span className="text-slate-600">Your approved pay for closed pay periods. Not your official pay stub.</span>
          <span className="font-semibold underline underline-offset-2">Open ›</span>
        </Link>
      )}
      <SwapRequests items={swaps} />
      {features().pickups && <ReleasedShiftBoard offers={offers.filter((o) => o.released)} />}
      {/* Released shifts get their own board (Jake, 2026-11-20); open spots stay in their own list. */}
      <OpenShifts offers={offers.filter((o) => !o.released)} />
      <HoursThisWeek scheduled={hours.scheduled} limit={hours.limit} day={day} />
      <div className="mt-8 mb-3 flex items-center justify-between">
        <SectionTitle icon="calendar">Upcoming Shifts</SectionTitle>
        <Link href="/my" className="tap text-sm font-medium text-brand hover:underline">
          My schedule ›
        </Link>
      </div>
      {shifts.length ? (
        <ul className="card divide-y divide-slate-100">
          {shifts.map((s, i) => (
            <li key={s.id} className={`p-4 text-sm ${i >= 2 ? "max-sm:hidden" : ""}`}>
              {/* Venue and show type, as on My Schedule (Jake, 2026-11-26). */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-brand">
                    {formatDay(s.startsAt)}
                    {/* A released shift says so on its card (Dec 1 list, Jake). */}
                    {s.releasedAt && (
                      <Tally tone="wait" pill className="ml-2">
                        Released
                      </Tally>
                    )}
                  </p>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-slate-600">
                    {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                    {s.venue && ` · ${s.venue}`}
                  </p>
                </div>
                <ShowTypeChip showType={typeById.get(s.showTypeId ?? -1)} />
              </div>
              <ShiftWeather w={forecast && weatherAt(forecast.hours, s.gameStartsAt)} />
              {s.startsAt > now ? (
                <ReleaseShift
                  shiftId={s.id}
                  released={!!s.releasedAt}
                  label={`${s.title} · ${s.positionName}`}
                  closedHours={!s.releasedAt && tooLateToRelease(s.startsAt, now, cutoff) ? cutoff : undefined}
                  extra={
                    <>
                      {!s.releasedAt && <SwapShift shiftId={s.id} label={`${s.title} · ${s.positionName} · ${formatShortDay(s.startsAt)}`} />}
                      {/* One tap, not inside More (review, 2026-11-26). */}
                      {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                      {checklistOf(s)}
                      {glanceOf(s)}
                      <ShiftMore>
                        <CrewList shiftId={s.id} label={s.title} />
                        {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} label={s.title} />}
                      </ShiftMore>
                    </>
                  }
                />
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <CrewList shiftId={s.id} label={s.title} />
                  {features().matchup && sportOf(s) && <MatchupPreview shiftId={s.id} label={s.title} />}
                  {detailsOf(s) && <ShiftDetails details={detailsOf(s)!} label={s.title} />}
                  {checklistOf(s)}
                  {glanceOf(s)}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>You have no upcoming shifts.</Empty>
      )}
      <div className="mt-8">{polls}</div>
      {wrap && wrap.games > 0 && (
        <Link
          href={`/wrap?term=${wrap.term.from}`}
          // Fixed colors, not the theme's: dark mode flips slate/white/brand, which left this line faint on the gradient (walkthrough, Dec 21).
          style={{ background: "linear-gradient(to right, #0f172a, #1d3461)", color: "#ffffff" }}
          className="card mt-8 flex items-center justify-between gap-3 px-4 py-3 hover:opacity-95"
        >
          <span>
            <span className="block font-display text-xl font-bold tracking-wide uppercase">Your {wrap.term.label} Wrap</span>
            <span className="text-sm" style={{ color: "#e2e8f0" }}>
              {wrap.games} {wrap.games === 1 ? "game" : "games"} · {wrap.hours} hours. See your semester and share it.
            </span>
          </span>
          <span aria-hidden className="text-2xl">
            ›
          </span>
        </Link>
      )}
      {birthday && <div className="mt-8">{birthday}</div>}
      {panel("weather", "Game Day Weather", weather)}
      {panel("birthdays", "Birthdays", birthdays)}
      {panel("files", "Shared Files", files)}
      {slack && panel("slack", "Slack", <SlackPanel feeds={slack} admin={false} />)}
    </div>
  );
}
