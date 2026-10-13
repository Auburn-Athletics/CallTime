import Link from "next/link";
import { EventCard } from "@/components/event-card";
import { Empty, PageHeader, ShowTypeChip, StatusBadge } from "@/components/ui";
import type { ShowType } from "@/db/schema";
import { coverage, listEvents, listShowTypes, type EventWithShifts } from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { addDays, dayKey, formatDay, formatShortDay, formatTime, toDate, today, weekStart } from "@/lib/time";

export const metadata = { title: "Schedule" };

const VIEWS = ["day", "week", "month", "timeline"] as const;
type View = (typeof VIEWS)[number];
const MAX_TIMELINE_DAYS = 92;
const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

type Search = { view?: string; date?: string; from?: string; to?: string; show?: string };

/** The date range a view covers: [from, to). */
function rangeFor(view: View, date: string, search: Search): { from: string; to: string } {
  if (view === "day") return { from: date, to: addDays(date, 1) };
  if (view === "week") {
    const from = weekStart(date);
    return { from, to: addDays(from, 7) };
  }
  if (view === "month") {
    const first = `${date.slice(0, 7)}-01`;
    const from = weekStart(first);
    return { from, to: addDays(from, 42) };
  }
  let from = isDay(search.from) ? search.from! : date;
  let to = isDay(search.to) ? search.to! : addDays(from, 27);
  if (to < from) [from, to] = [to, from];
  const last = addDays(from, MAX_TIMELINE_DAYS - 1);
  return { from, to: addDays(to > last ? last : to, 1) };
}

function shiftDate(view: View, date: string, dir: 1 | -1): string {
  if (view === "day") return addDays(date, dir);
  if (view === "week") return addDays(date, 7 * dir);
  const d = toDate(date);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + dir);
  return d.toISOString().slice(0, 10);
}

function title(view: View, date: string, from: string, to: string) {
  if (view === "day") return formatDay(`${date} 00:00:00`);
  if (view === "month") {
    return toDate(date).toLocaleString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  return `${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${addDays(to, -1)} 00:00:00`)}`;
}

function daysIn(from: string, to: string) {
  const days: string[] = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  return days;
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const view: View = VIEWS.includes(search.view as View) ? (search.view as View) : "week";
  const date = isDay(search.date) ? search.date! : today();
  const showId = Number(search.show) || undefined;
  const { from, to } = rangeFor(view, date, search);

  const [showTypes, events] = await Promise.all([listShowTypes(), listEvents(from, to, showId)]);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  const byDay = new Map<string, EventWithShifts[]>();
  for (const e of events) {
    const k = dayKey(e.callTime);
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }

  // Builds a link that keeps the current view, date, and filter unless overridden.
  const href = (over: Partial<Record<keyof Search, string | undefined>>) => {
    const params = new URLSearchParams();
    const merged: Search = { view, date, show: search.show, from: search.from, to: search.to, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
    return `/schedule?${params}`;
  };

  const newEventHref = newGameHref(view === "day" ? date : today(), showId);

  return (
    <>
      <PageHeader
        title="Schedule"
        subtitle={title(view, date, from, to)}
        actions={
          <Link href={newEventHref} className="btn-primary">
            New game
          </Link>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" role="tablist" aria-label="View">
          {VIEWS.map((v) => (
            <Link
              key={v}
              href={href({ view: v, from: undefined, to: undefined })}
              role="tab"
              aria-selected={v === view}
              className={`rounded-md px-3 py-1.5 text-sm font-medium capitalize ${
                v === view ? "bg-brand text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {v}
            </Link>
          ))}
        </div>

        {view === "timeline" ? (
          <form action="/schedule" className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="view" value="timeline" />
            {search.show && <input type="hidden" name="show" value={search.show} />}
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
          <div className="flex items-center gap-1">
            <Link href={href({ date: shiftDate(view, date, -1) })} className="btn-secondary" aria-label="Previous">
              ‹
            </Link>
            <Link href={href({ date: today() })} className="btn-secondary">
              Today
            </Link>
            <Link href={href({ date: shiftDate(view, date, 1) })} className="btn-secondary" aria-label="Next">
              ›
            </Link>
          </div>
        )}
      </div>

      <div className="mb-6 flex flex-wrap gap-2" aria-label="Show type">
        <Link
          href={href({ show: undefined })}
          className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
            !showId ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
          }`}
        >
          All shows
        </Link>
        {showTypes.map((t) => (
          <Link
            key={t.id}
            href={href({ show: String(t.id) })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ring-1 ring-inset ${
              showId === t.id ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${showColor(t.color).dot}`} />
            {t.name}
          </Link>
        ))}
      </div>

      {view !== "day" && (
        <p className="mb-3 text-xs text-slate-500">Click a day to add a game.</p>
      )}
      {view === "day" && <DayView events={events} typeById={typeById} />}
      {view === "week" && <WeekView days={daysIn(from, to)} byDay={byDay} typeById={typeById} showId={showId} />}
      {view === "month" && (
        <MonthView days={daysIn(from, to)} month={date.slice(0, 7)} byDay={byDay} typeById={typeById} showId={showId} />
      )}
      {view === "timeline" && (
        <TimelineView
          days={daysIn(from, to)}
          events={events}
          showTypes={showId ? showTypes.filter((t) => t.id === showId) : showTypes}
        />
      )}
    </>
  );
}

type TypeMap = Map<number, ShowType>;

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
      <span className="rounded-md bg-white/80 px-1.5 text-xs font-medium text-brand opacity-70 sm:opacity-0 sm:group-hover:opacity-100">
        + Add
      </span>
    </Link>
  );
}

function DayView({ events, typeById }: { events: EventWithShifts[]; typeById: TypeMap }) {
  if (!events.length) return <Empty>No games this day. Use New game to add one.</Empty>;
  return (
    <div className="space-y-4">
      {events.map((e) => {
        const type = typeById.get(e.showTypeId ?? -1);
        const c = coverage(e);
        return (
          <div key={e.id} className={`card border-l-4 p-4 ${showColor(type?.color).edge}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link href={`/events/${e.id}`} className="text-lg font-medium hover:underline">
                  {e.title}
                </Link>
                <p className="text-sm text-slate-500">
                  Call {formatTime(e.callTime)} · Air {formatTime(e.startsAt)} – {formatTime(e.endsAt)}
                  {e.venue && ` · ${e.venue}`}
                  {e.outlet && ` · ${e.outlet}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ShowTypeChip showType={type} />
                <span className="text-xs text-slate-500">
                  {c.confirmed}/{c.total} confirmed
                </span>
              </div>
            </div>
            {e.shifts.length > 0 && (
              <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-sm">
                {e.shifts.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-slate-500">{s.positionName}</span>
                    <span className="flex items-center gap-2">
                      <span className={s.personName ? "" : "text-slate-400"}>{s.personName ?? "Unfilled"}</span>
                      <StatusBadge status={s.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function WeekView({
  days,
  byDay,
  typeById,
  showId,
}: {
  days: string[];
  byDay: Map<string, EventWithShifts[]>;
  typeById: TypeMap;
  showId?: number;
}) {
  const now = today();
  return (
    <div className="grid gap-3 lg:grid-cols-7">
      {days.map((d) => {
        const list = byDay.get(d) ?? [];
        return (
          <div key={d} className="relative min-h-24 rounded-xl border border-slate-200 bg-white/60 p-2 lg:min-h-64">
            <AddGameArea day={d} showId={showId} label={`Add a game on ${formatDay(`${d} 00:00:00`)}`} />
            <div className="pointer-events-none relative space-y-2 pb-6 [&_a]:pointer-events-auto">
              <p className={`text-sm font-semibold ${d === now ? "text-accent" : "text-slate-600"}`}>{formatDay(`${d} 00:00:00`)}</p>
              {list.map((e) => (
                <EventCard key={e.id} event={e} showType={typeById.get(e.showTypeId ?? -1)} showDay={false} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MonthView({
  days,
  month,
  byDay,
  typeById,
  showId,
}: {
  days: string[];
  month: string;
  byDay: Map<string, EventWithShifts[]>;
  typeById: TypeMap;
  showId?: number;
}) {
  const now = today();
  return (
    <div className="card overflow-hidden">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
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
              className={`relative min-h-16 border-r border-b border-slate-100 sm:min-h-28 ${inMonth ? "" : "bg-slate-50/70 text-slate-400"}`}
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
                      title={`${e.title} · ${formatTime(e.callTime)} call`}
                      className={`flex items-center gap-1 rounded px-1 py-0.5 text-[11px] leading-tight hover:bg-slate-100 ${showColor(type?.color).chip} ring-0`}
                    >
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${showColor(type?.color).dot}`} />
                      <span className="hidden truncate sm:inline">
                        {formatTime(e.callTime)} {e.title}
                      </span>
                      {c.open > 0 && <span className="ml-auto hidden font-semibold text-amber-700 sm:inline">{c.open}</span>}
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
function TimelineView({ days, events, showTypes }: { days: string[]; events: EventWithShifts[]; showTypes: ShowType[] }) {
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
          <Lane key={lane.key} lane={lane} days={days} />
        ))}
      </div>
    </div>
  );
}

function Lane({ lane, days }: { lane: { type: ShowType | null; events: EventWithShifts[] }; days: string[] }) {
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
                  className={`block rounded-md px-2 py-1 text-xs ring-1 ring-inset hover:brightness-95 ${colors.chip}`}
                >
                  <span className="block truncate font-medium">{e.title}</span>
                  <span className="block opacity-80">
                    {formatTime(e.callTime)} call · {c.confirmed}/{c.total}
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
