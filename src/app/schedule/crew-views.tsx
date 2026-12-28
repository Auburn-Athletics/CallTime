import { payFor, type Rate } from "@/lib/pay";
import Link from "next/link";
import { Fragment } from "react";
import { Avatar, Empty, isReleased, SeenEye } from "@/components/ui";
import type { Position, ShowType } from "@/db/schema";
import type { EventWithShifts, PersonWithPositions, ShiftRow, ShowTypeWithPositions } from "@/lib/data";
import { money } from "@/lib/money";
import { showColor } from "@/lib/show-colors";
import { sportOf, withoutSport } from "@/lib/matchup-sports";
import { SportIcon } from "@/components/sport-icon";
import { dateLocale, dayKey, formatHours, formatNumericDate, formatTime, hoursBetween, toDate, today } from "@/lib/time";
import { PickBlock } from "./pick-block";
import { AddShift, type AddShiftGame } from "./add-shift";
import { DaySelectAll, SelectableShift } from "./bulk-edit";

// Week views that answer "who and what": one row per position or per person,
// one column per day, plus a plain list grouped by day.

type TypeMap = Map<number, ShowType>;
type Placed = { shift: ShiftRow; event: EventWithShifts; type?: ShowType };
/** Whether the viewer can pick crew for a position on a show type; those shifts open the crew picker. */
type CanPick = (showTypeId: number | null, positionId: number) => boolean;

const hours = (n: number) => `${formatHours(n)}h`;
const timeRange = (s: { startsAt: string; endsAt: string }) => `${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
const lastFirst = (p: { firstName: string; lastName: string }) => `${p.lastName}, ${p.firstName}`;

function placeShifts(events: EventWithShifts[], typeById: TypeMap): Placed[] {
  return events
    .flatMap((event) => event.shifts.map((shift) => ({ shift, event, type: typeById.get(event.showTypeId ?? -1) })))
    .sort((a, b) => a.shift.startsAt.localeCompare(b.shift.startsAt) || a.event.title.localeCompare(b.event.title));
}

/**
 * Items split by show type, in show type order, with no show type last: the
 * schedule keeps each show type's shifts together (Jake, 2026-10-14).
 */
export function byShowType<T>(items: T[], typeOf: (item: T) => number | null, typeById: TypeMap) {
  const order = [...typeById.keys()];
  const rank = (id: number | null) => (id == null || !order.includes(id) ? order.length : order.indexOf(id));
  const ids = [...new Set(items.map(typeOf))].sort((a, b) => rank(a) - rank(b));
  return ids.map((showTypeId) => ({
    showTypeId,
    type: showTypeId == null ? undefined : typeById.get(showTypeId),
    items: items.filter((i) => typeOf(i) === showTypeId),
  }));
}

/** A show type's name with its color, heading its part of a schedule view. */
export function ShowTypeHeading({ type, children }: { type?: ShowType; children?: React.ReactNode }) {
  return (
    <span className="flex w-max items-center gap-2">
      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${showColor(type?.color).dot}`} aria-hidden />
      <span className="font-semibold">{type?.name ?? "No show type"}</span>
      {children && <span className="text-xs text-slate-500 time">{children}</span>}
    </span>
  );
}

/** A full-width band across a week grid, starting a show type's rows. */
function GridSection({ type, children }: { type?: ShowType; children?: React.ReactNode }) {
  return (
    <div className="col-span-full border-b border-slate-200 bg-slate-100 py-1.5 text-sm">
      <div className="sticky left-0 px-3">
        <ShowTypeHeading type={type}>{children}</ShowTypeHeading>
      </div>
    </div>
  );
}

function DayHeader({ day, ids }: { day: string; ids?: number[] }) {
  const d = toDate(day);
  const isToday = day === today();
  return (
    <div
      className={`border-b border-slate-200 bg-slate-50 px-2 py-2 text-xs font-medium ${isToday ? "border-b-2 border-b-accent bg-orange-50 font-semibold text-accent" : "text-slate-500"}`}
    >
      {d.toLocaleDateString(dateLocale(), { weekday: "short", timeZone: "UTC" })} {formatNumericDate(day, false)}
      {/* Bulk Edit: Select All for the day's shifts the viewer schedules (Jake, 2026-11-26). */}
      {ids && <DaySelectAll ids={ids} day={formatNumericDate(day, false)} />}
    </div>
  );
}

/** A day's cell: blocks stacked in a week, side by side when one day has the whole width. */
const cell = (days: string[]) => (days.length === 1 ? "grid content-start gap-1 sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]" : "space-y-1");

/** A sticky grid with a label column and one column per day; scrolls sideways on phones. */
function WeekGrid({
  days,
  corner,
  picked,
  loads,
  legend,
  children,
}: {
  days: string[];
  corner: string;
  picked?: Placed[];
  /** Shifts on each day, so busy days get wider columns and empty ones narrower (walkthrough, Dec 21). */
  loads?: number[];
  /** A line under the corner label saying what the small icons under each row mean. */
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  // Wide screens only: days with nothing on them take half a column, the busiest take twice as much. Phones scroll sideways as before.
  const dayCols =
    loads && loads.length === days.length && days.length > 1
      ? loads.map((n) => `minmax(0,${n === 0 ? 0.5 : +(1 + Math.min(n, 12) / 12).toFixed(2)}fr)`).join(" ")
      : "repeat(7,minmax(0,1fr))";
  return (
    <div className="card overflow-x-auto print:overflow-visible">
      {/* A week: a narrow name column on phones so a day or two fits beside it. One day gets the full width. */}
      <div
        className={
          days.length === 1
            ? "grid grid-cols-[8rem_1fr] sm:grid-cols-[11rem_1fr]"
            : "grid min-w-max grid-cols-[8rem_repeat(7,7.5rem)] sm:grid-cols-[11rem_repeat(7,minmax(8rem,1fr))] lg:min-w-0 lg:grid-cols-[9rem_var(--day-cols)] print:min-w-0 print:grid-cols-[9rem_repeat(7,minmax(0,1fr))]"
        }
        style={{ "--day-cols": dayCols } as React.CSSProperties}
      >
        <div className="sticky left-0 z-10 border-r border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500">
          {corner}
          {legend}
        </div>
        {days.map((d) => (
          <DayHeader key={d} day={d} ids={picked?.filter((p) => dayKey(p.shift.startsAt) === d).map((p) => p.shift.id)} />
        ))}
        {children}
      </div>
    </div>
  );
}

function RowLabel({ children }: { children: React.ReactNode }) {
  return <div className="sticky left-0 z-10 flex items-start gap-2 border-r border-b border-slate-200 bg-white px-3 py-1.5 text-sm">{children}</div>;
}

/**
 * The game on a shift chip (look upgrade, Jake 2026-11-05): the opponent in the condensed face, "vs." dropped and
 * "at" shown as @, so a narrow week column fits the name instead of cutting it off.
 */
function chipTitle(title: string, sport: ReturnType<typeof sportOf>) {
  const t = withoutSport(title, sport);
  return t.replace(/^(vs\.?|v\.?)\s+/i, "").replace(/^(at|@)\s+/i, "@ ");
}

/** One shift as a small colored block that opens its game, or with `pick`, that position's crew picker. */
function ShiftBlock({ p, detail, pick, ids }: { p: Placed; detail: string; pick?: boolean; ids?: number[] }) {
  const colors = showColor(p.type?.color);
  // A colored stripe for the show type and the sport's icon in place of its name (Jake, 2026-11-02). An empty spot is
  // a dashed amber outline, so the week reads as a to-do list (review, Jake 2026-11-26).
  const empty = !p.shift.personId;
  const className = empty
    ? "block rounded-md border-2 border-dashed border-amber-400 bg-white/70 px-2 py-1 text-xs text-amber-900 hover:bg-amber-50"
    : `block rounded-md border-l-4 px-2 py-1 text-xs ring-1 ring-inset hover:brightness-95 ${colors.chip} ${colors.edge}`;
  const title = `${p.event.title} · ${p.shift.positionName} · ${timeRange(p.shift)}`;
  const sport = sportOf({ sport: p.event.sport, title: p.event.title, showTypeName: p.type?.name });
  const body = (
    <>
      <span className="flex items-start justify-between gap-1">
        <span className="flex min-w-0 items-center gap-1">
          <SportIcon sport={sport} className="h-3.5 w-3.5" />
          <span className="line-clamp-2 font-display text-sm leading-tight font-semibold tracking-wide">{chipTitle(p.event.title, sport)}</span>
        </span>
        {p.shift.personId && <SeenEye seenAt={p.shift.seenAt} className="mt-0.5" />}
      </span>
      <span className={`block truncate ${empty ? "font-semibold" : ""}`}>{detail}</span>
      <span className="time block text-xs">{timeRange(p.shift)}</span>
      {/* Released shifts are tagged on the schedule too, not only on Coverage (Nov 27 list, Jake). */}
      {isReleased(p.shift) && (
        <span className="mt-0.5 inline-block rounded bg-violet-100 px-1 text-[11px] font-semibold text-violet-900">Released</span>
      )}
      {empty && p.shift.pickup && (
        <span className="mt-0.5 inline-block rounded bg-sky-100 px-1 text-[11px] font-semibold text-sky-900">Open for Pickup</span>
      )}
    </>
  );
  if (pick)
    return (
      // In Bulk Edit mode the box gets a check box instead of opening the picker (Jake, 2026-11-26).
      <SelectableShift ids={ids ?? [p.shift.id]} label={`${p.event.title}, ${p.shift.positionName}, ${detail}`}>
        <PickBlock eventId={p.event.id} positionId={p.shift.positionId} className={`w-full ${className}`} title={`${title}. Select Crew`}>
          {body}
        </PickBlock>
      </SelectableShift>
    );
  return (
    <Link href={`/events/${p.event.id}`} className={className} title={title}>
      {body}
    </Link>
  );
}

/** Rows are positions: who is working each position each day, and which spots are still open. */
export function PositionView({
  days,
  events,
  positions,
  typeById,
  rateOf,
  canPick,
  games,
  newGameTypes,
}: {
  days: string[];
  events: EventWithShifts[];
  positions: Position[];
  typeById: TypeMap;
  /** The week's games the viewer can add shifts to, for Add shift and each cell's +. */
  games: AddShiftGame[];
  /** Show types the viewer can add games for, for New game from Add shift and each cell's +. */
  newGameTypes: ShowTypeWithPositions[];
  canPick: CanPick;
  /** The rate for a person (or an open spot) in a position and show type: theirs, else the position's. Null hides pay. */
  rateOf: ((personId: number | null, positionId: number, showTypeName: string | null | undefined, eventId?: number | null) => Rate | null) | null;
}) {
  const placed = placeShifts(events, typeById);
  const positionList = positions.map((p) => ({ id: p.id, name: p.name }));
  if (!placed.length)
    return (
      <>
        <Empty>No shifts this week.</Empty>
      </>
    );
  // Budget: each shift's pay at the rate of whoever works it (Linear or Football per game, or hourly, by show type); open shifts use the position's rate.
  const showPay = rateOf != null;
  const cost = (p: Placed) => {
    if (!rateOf) return null;
    const rate = rateOf(p.shift.personId, p.shift.positionId, p.type?.name, p.event.id);
    return rate == null ? null : payFor(rate, hoursBetween(p.shift.startsAt, p.shift.endsAt));
  };
  const weekBudget = placed.reduce((n, p) => n + (cost(p) ?? 0), 0);
  const weekHours = placed.reduce((n, p) => n + hoursBetween(p.shift.startsAt, p.shift.endsAt), 0);
  const sum = (list: Placed[]) => ({
    hours: list.reduce((n, p) => n + hoursBetween(p.shift.startsAt, p.shift.endsAt), 0),
    budget: list.reduce((n, p) => n + (cost(p) ?? 0), 0),
  });
  return (
    <>
      <WeekGrid
        days={days}
        corner="Position"
        picked={placed.filter((p) => canPick(p.event.showTypeId, p.shift.positionId))}
        loads={days.map((d) => placed.filter((p) => dayKey(p.shift.startsAt) === d).length)}
        legend={
          <span className="mt-1 block text-[11px] leading-snug font-normal">
            Under each position: clock is hours, person is people{showPay ? ", card is budget" : ""}.
          </span>
        }
      >
        {byShowType(placed, (p) => p.event.showTypeId ?? null, typeById).map(({ showTypeId, type, items: inGroup }) => {
          const totals = sum(inGroup);
          return (
            <Fragment key={showTypeId ?? "none"}>
              <GridSection type={type}>
                {formatHours(totals.hours)} hrs{showPay && totals.budget > 0 && <> · {money(totals.budget)}</>}
              </GridSection>
              {positions
                .filter((pos) => inGroup.some((p) => p.shift.positionId === pos.id))
                .map((pos) => {
                  const mine = inGroup.filter((p) => p.shift.positionId === pos.id);
                  const total = mine.reduce((n, p) => n + hoursBetween(p.shift.startsAt, p.shift.endsAt), 0);
                  const people = new Set(mine.map((p) => p.shift.personId).filter(Boolean)).size;
                  const open = mine.filter((p) => !p.shift.personId).length;
                  const costs = mine.map(cost);
                  const budget = costs.reduce<number>((n, c) => n + (c ?? 0), 0);
                  const unpriced = costs.some((c) => c == null);
                  return (
                    <PositionRow
                      key={pos.id}
                      days={days}
                      shifts={mine}
                      canPick={canPick}
                      games={games.filter((g) => g.showTypeId === showTypeId)}
                      newGameTypes={newGameTypes}
                      showTypeId={showTypeId ?? undefined}
                      position={pos}
                      positions={positionList}
                    >
                      <div className="min-w-0">
                        <p className="font-medium">{pos.name}</p>
                        <PositionTotals hours={total} people={people} budget={!showPay || (unpriced && !budget) ? null : budget} />
                        {open > 0 && <p className="text-xs font-semibold text-amber-700">{open} open</p>}
                        {showPay && unpriced && (
                          <p className="text-[11px] text-slate-500">{budget > 0 ? "Some shifts have no pay rate" : "No pay rate set"}</p>
                        )}
                      </div>
                    </PositionRow>
                  );
                })}
            </Fragment>
          );
        })}
        <RowLabel>
          <div className="min-w-0">
            <p className="font-semibold">{days.length === 1 ? "Day Total" : "Week Total"}</p>
            <PositionTotals
              hours={weekHours}
              people={new Set(placed.map((p) => p.shift.personId).filter(Boolean)).size}
              budget={showPay ? weekBudget : null}
            />
          </div>
        </RowLabel>
        {days.map((d) => {
          const dayShifts = placed.filter((p) => dayKey(p.shift.startsAt) === d);
          const dayBudget = dayShifts.reduce((n, p) => n + (cost(p) ?? 0), 0);
          const dayHours = dayShifts.reduce((n, p) => n + hoursBetween(p.shift.startsAt, p.shift.endsAt), 0);
          return (
            <div key={d} className="border-b border-slate-100 bg-slate-50 p-2 text-xs text-slate-600 time">
              {dayShifts.length > 0 && (
                <>
                  <p>{formatHours(dayHours)} hrs</p>
                  {showPay && dayBudget > 0 && <p className="font-medium text-slate-800">{money(dayBudget)}</p>}
                </>
              )}
            </div>
          );
        })}
      </WeekGrid>
    </>
  );
}

/** Hours, people, and budget for a row, with small icons like Humanity's position totals. */
function PositionTotals({ hours: h, people, budget }: { hours: number; people: number; budget: number | null }) {
  const icon = "h-3.5 w-3.5 shrink-0";
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 time">
      <span className="inline-flex items-center gap-1" title="Total hours">
        <svg viewBox="0 0 20 20" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="10" cy="10" r="7.5" />
          <path d="M10 6v4l2.5 1.5" />
        </svg>
        {formatHours(h)}
        <span className="sr-only">hours</span>
      </span>
      <span className="inline-flex items-center gap-1" title="People">
        <svg viewBox="0 0 20 20" className={icon} fill="currentColor" aria-hidden>
          <circle cx="10" cy="6.5" r="3.5" />
          <path d="M3 17c0-3.5 3.1-6 7-6s7 2.5 7 6z" />
        </svg>
        {people}
        <span className="sr-only">{people === 1 ? "person" : "people"}</span>
      </span>
      {/* No $0 when only full-time staff (who aren't paid per shift) are on it (Jake, 2026-11-26). */}
      {budget != null && budget > 0 && (
        <span className="inline-flex items-center gap-1 font-medium text-slate-800" title="Budget">
          <svg viewBox="0 0 20 20" className={icon} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="2.5" y="5" width="15" height="10" rx="1.5" />
            <circle cx="10" cy="10" r="2.2" />
          </svg>
          {money(budget)}
          <span className="sr-only">budget</span>
        </span>
      )}
    </p>
  );
}

function PositionRow({
  days,
  shifts,
  canPick,
  games,
  newGameTypes,
  showTypeId,
  position,
  positions,
  children,
}: {
  days: string[];
  shifts: Placed[];
  canPick: CanPick;
  games: AddShiftGame[];
  newGameTypes: ShowTypeWithPositions[];
  /** The show type section the row is in; a new game from its + starts on it. */
  showTypeId?: number;
  position: Position;
  positions: { id: number; name: string }[];
  children: React.ReactNode;
}) {
  return (
    <>
      <RowLabel>{children}</RowLabel>
      {days.map((d) => (
        <div key={d} className={`group relative border-b border-slate-100 p-1 sm:min-h-9 sm:pb-1 ${cell(days)}`}>
          {shifts
            .filter((p) => p.shift.personId && dayKey(p.shift.startsAt) === d)
            .map((p) => (
              <ShiftBlock key={p.shift.id} p={p} detail={p.shift.personName!} pick={canPick(p.event.showTypeId, p.shift.positionId)} />
            ))}
          {/* Empty spots after the crew, one dashed chip per game and time with how many are open. */}
          {groupOpen(shifts.filter((p) => !p.shift.personId && dayKey(p.shift.startsAt) === d)).map(({ p, count }) => (
            <ShiftBlock key={p.shift.id} p={p} detail={count > 1 ? `${count} open` : "Open"} pick={canPick(p.event.showTypeId, p.shift.positionId)} />
          ))}
          {/* Add a forgotten shift for this position on one of the day's games, or a new game that day. */}
          <AddShift
            games={games.filter((g) => g.day === d && (g.positionIds === "all" || g.positionIds.includes(position.id)))}
            positions={positions}
            showTypes={newGameTypes}
            showTypeId={showTypeId}
            day={d}
            positionId={position.id}
            compact
          />
        </div>
      ))}
    </>
  );
}

/** Open spots for the same game, position, and times, as one block with a count. */
function groupOpen(open: Placed[]) {
  const groups = new Map<string, { p: Placed; count: number; ids: number[] }>();
  for (const p of open) {
    const k = `${p.event.id}|${p.shift.positionId}|${p.shift.startsAt}|${p.shift.endsAt}`;
    const g = groups.get(k);
    if (g) {
      g.count++;
      g.ids.push(p.shift.id);
    } else groups.set(k, { p, count: 1, ids: [p.shift.id] });
  }
  return [...groups.values()];
}

/** Rows are people: everyone on staff, with a block on each day they are scheduled. */
export function EmployeeView({
  days,
  events,
  people,
  typeById,
  unavailable,
  hideOpen,
  canPick,
}: {
  days: string[];
  events: EventWithShifts[];
  people: PersonWithPositions[];
  typeById: TypeMap;
  unavailable: Map<string, string[]>;
  hideOpen?: boolean;
  canPick: CanPick;
}) {
  const placed = placeShifts(events, typeById);
  const row = (person: PersonWithPositions, mine: Placed[]) => {
    const total = mine.reduce((sum, p) => sum + hoursBetween(p.shift.startsAt, p.shift.endsAt), 0);
    return (
      <EmployeeRow key={person.id} days={days} shifts={mine} unavailable={(d) => unavailable.get(`${person.id}:${d}`) ?? []} canPick={canPick}>
        <Avatar person={person} size={28} />
        <div className="min-w-0">
          <Link href={`/staff/${person.id}`} className="block truncate font-medium hover:underline">
            {lastFirst(person)}
          </Link>
          {mine.length > 0 && (
            <p className="text-xs text-slate-500">
              {hours(total)} · {mine.length} {mine.length === 1 ? "shift" : "shifts"}
            </p>
          )}
        </div>
      </EmployeeRow>
    );
  };
  // Each show type's open shifts and crew together (Jake, 2026-10-14); someone working two show types shows in both.
  // Everyone not working this week is listed last.
  const working = new Set(placed.map((p) => p.shift.personId));
  const idle = people.filter((p) => !working.has(p.id));
  return (
    <WeekGrid
      days={days}
      corner="Employee"
      picked={placed.filter((p) => canPick(p.event.showTypeId, p.shift.positionId))}
      loads={days.map((d) => placed.filter((p) => dayKey(p.shift.startsAt) === d).length)}
    >
      {byShowType(placed, (p) => p.event.showTypeId ?? null, typeById).map(({ showTypeId, type, items }) => {
        const open = items.filter((p) => !p.shift.personId);
        const crew = people.filter((person) => items.some((p) => p.shift.personId === person.id));
        if (!crew.length && (hideOpen || !open.length)) return null;
        return (
          <Fragment key={showTypeId ?? "none"}>
            <GridSection type={type}>
              {crew.length} {crew.length === 1 ? "person" : "people"}
              {!hideOpen && open.length > 0 ? ` · ${open.length} open` : ""}
            </GridSection>
            {!hideOpen && open.length > 0 && (
              <>
                <RowLabel>
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-800">
                    {open.length}
                  </span>
                  <span className="font-medium">Open shifts</span>
                </RowLabel>
                {days.map((d) => (
                  <div key={d} className={`border-b border-slate-200 bg-amber-50/40 p-1 ${cell(days)}`}>
                    {groupOpen(open.filter((p) => dayKey(p.shift.startsAt) === d)).map(({ p, count, ids }) => (
                      <ShiftBlock
                        key={p.shift.id}
                        p={p}
                        ids={ids}
                        detail={count > 1 ? `${p.shift.positionName} ×${count}` : p.shift.positionName}
                        pick={canPick(p.event.showTypeId, p.shift.positionId)}
                      />
                    ))}
                  </div>
                ))}
              </>
            )}
            {crew.map((person) =>
              row(
                person,
                items.filter((p) => p.shift.personId === person.id),
              ),
            )}
          </Fragment>
        );
      })}
      {idle.length > 0 && (
        <>
          <div className="col-span-full border-b border-slate-200 bg-slate-100 py-1.5 text-sm">
            <div className="sticky left-0 w-max px-3 font-semibold text-slate-600">
              Not scheduled <span className="text-xs font-normal text-slate-500">{idle.length}</span>
            </div>
          </div>
          {idle.map((person) => row(person, []))}
        </>
      )}
    </WeekGrid>
  );
}

function EmployeeRow({
  days,
  shifts,
  unavailable,
  canPick,
  children,
}: {
  days: string[];
  shifts: Placed[];
  unavailable: (day: string) => string[];
  canPick: CanPick;
  children: React.ReactNode;
}) {
  return (
    <>
      <RowLabel>{children}</RowLabel>
      {days.map((d) => {
        const off = unavailable(d);
        const allDay = off.includes("");
        return (
          <div key={d} className={`border-b border-slate-100 p-1 ${cell(days)} ${allDay ? "bg-slate-100" : ""}`}>
            {allDay ? (
              <p className="px-1 text-[11px] text-slate-500">Unavailable</p>
            ) : (
              off.map((t) => (
                <p key={t} className="px-1 text-[11px] text-slate-500">
                  Unavailable {t}
                </p>
              ))
            )}
            {shifts
              .filter((p) => dayKey(p.shift.startsAt) === d)
              .map((p) => (
                <ShiftBlock key={p.shift.id} p={p} detail={p.shift.positionName} pick={canPick(p.event.showTypeId, p.shift.positionId)} />
              ))}
          </div>
        );
      })}
    </>
  );
}

/** Day by day: each position on each game with its show type, time window, and who is working it. */
export function ListView({ days, events, typeById, canPick }: { days: string[]; events: EventWithShifts[]; typeById: TypeMap; canPick: CanPick }) {
  const placed = placeShifts(events, typeById);
  if (!placed.length) return <Empty>No shifts this week.</Empty>;
  const now = today();
  return (
    <div className="space-y-6">
      {days.map((d) => {
        const dayShifts = placed.filter((p) => dayKey(p.shift.startsAt) === d);
        if (!dayShifts.length) return null;
        // One line per game, position, and time window, with everyone on it.
        const groups = new Map<string, Placed[]>();
        for (const p of dayShifts) {
          const k = `${p.event.id}|${p.shift.positionId}|${p.shift.startsAt}|${p.shift.endsAt}`;
          groups.set(k, [...(groups.get(k) ?? []), p]);
        }
        const date = toDate(d);
        return (
          <section key={d}>
            <h2 className="mb-2 flex items-center gap-3">
              <span
                className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-xl font-semibold time ${
                  d === now ? "bg-brand text-white" : "bg-slate-100 text-slate-700"
                }`}
              >
                {date.getUTCDate()}
              </span>
              <span>
                <span className={`block font-semibold ${d === now ? "text-brand" : ""}`}>
                  {date.toLocaleDateString(dateLocale(), { weekday: "long", timeZone: "UTC" })}
                </span>
                <span className="block text-xs text-slate-500">
                  {date.toLocaleDateString(dateLocale(), { month: "short", year: "numeric", timeZone: "UTC" })}
                </span>
              </span>
            </h2>
            {byShowType([...groups.values()], (g) => g[0].event.showTypeId ?? null, typeById).map(({ showTypeId, type, items }) => (
              <div key={showTypeId ?? "none"} className="mb-3">
                <p className="mb-1 px-1 text-sm">
                  <ShowTypeHeading type={type} />
                </p>
                <ul className="card divide-y divide-slate-100">
                  {items.map((group) => {
                    const first = group[0];
                    const names = group.filter((p) => p.shift.personId);
                    const openCount = group.length - names.length;
                    const colors = showColor(first.type?.color);
                    const label = (
                      <>
                        <span className="block font-medium">
                          {first.event.title} · {first.shift.positionName}
                        </span>
                        <span className="block text-sm text-slate-600">
                          {timeRange(first.shift)} · {hours(hoursBetween(first.shift.startsAt, first.shift.endsAt))}
                        </span>
                      </>
                    );
                    return (
                      <li
                        key={first.shift.id}
                        className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-l-4 px-4 py-3 ${colors.edge}`}
                      >
                        {canPick(first.event.showTypeId, first.shift.positionId) ? (
                          <PickBlock
                            eventId={first.event.id}
                            positionId={first.shift.positionId}
                            className="min-w-0 hover:underline"
                            title={`${first.event.title} · ${first.shift.positionName}. Select Crew`}
                          >
                            {label}
                          </PickBlock>
                        ) : (
                          <Link href={`/events/${first.event.id}`} className="min-w-0 hover:underline">
                            {label}
                          </Link>
                        )}
                        <div className="text-sm sm:text-right">
                          {names.map((p) => (
                            <p key={p.shift.id}>
                              {p.shift.personName}
                              <SeenEye seenAt={p.shift.seenAt} className="ml-1 text-slate-500" />
                            </p>
                          ))}
                          {openCount > 0 && (
                            <p className="font-medium text-amber-700">
                              {names.length === 0 ? "Empty shift · " : ""}
                              {openCount} open {openCount === 1 ? "spot" : "spots"}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
