import Link from "next/link";
import { SeenEye, StatusBadge } from "@/components/ui";
import { gamePayRates, getPerson, hourLimitFor, listPositions, listShowTypesWithPositions, recentShiftsFor, upcomingShiftsFor } from "@/lib/data";
import { money } from "@/lib/money";
import {
  gameRate,
  payBasis,
  payFor,
  paysNothing,
  personRate,
  rateKinds,
  rateLabel,
  ratesOf,
  startingHourly,
  type Rate,
  type RateSet,
} from "@/lib/pay";
import { formatTime, hoursBetween, nowLocal, toDate, weekSpan } from "@/lib/time";
import { HourLimitPicker } from "./hour-limit";
import { PscRateForm } from "./psc-rate";
import { PositionAssignments } from "./position-assignments";

// Sections shared by an employee's profile (Staff) and their own My profile page.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const hrs = (h: number) => `${Math.round(h * 10) / 10} ${h === 1 ? "hr" : "hrs"}`;

type Person = NonNullable<Awaited<ReturnType<typeof getPerson>>>;
type ShiftLine = {
  id: number;
  eventId: number;
  title: string;
  positionId: number;
  positionName: string;
  startsAt: string;
  endsAt: string;
  showTypeId: number | null;
};

/** What the profile sections need: positions and show levels, pay rates, shifts, and the weekly hour limit. */
export async function profileData(person: Person, day: string) {
  const [positions, showTypes, upcoming, recent, hourLimit] = await Promise.all([
    listPositions(),
    listShowTypesWithPositions(),
    // Ended shifts are past as soon as they end (Nov 27 list, Jake).
    upcomingShiftsFor(person.id, day).then((list) => list.filter((s) => s.endsAt > nowLocal())),
    recentShiftsFor(person.id, nowLocal()),
    hourLimitFor(person, day),
  ]);
  const special = await gamePayRates([...new Set([...upcoming, ...recent].map((s) => s.eventId))]);

  // The rate they're paid for a position in a show type (Linear or Football per game, else hourly): their own, else the position's.
  // Full-time staff are paid $0.
  const ownRate = new Map(person.positionRates.map((r) => [r.positionId, r]));
  // Pay for This Game, when the game has one for the position, wins.
  const rateOf = (positionId: number, showTypeId: number | null, eventId?: number) => {
    const typeName = showTypes.find((t) => t.id === showTypeId)?.name;
    const position = positions.find((p) => p.id === positionId);
    const forGame = eventId == null ? undefined : special.get(eventId)?.get(positionId);
    if (forGame != null) return gameRate(person, typeName, position, forGame);
    return personRate(person, typeName, ownRate.get(positionId), position, person.pscRateCents);
  };

  // A position's starting rates for this person; an hourly-only one starts at the student or TES rate.
  const assignmentRates = (x: (typeof positions)[number] | undefined) =>
    x?.hourlyOnly
      ? { hourlyOnly: true, rates: { hourly: startingHourly(x, person), vb: null, linear: null, football: null, wepav: null } }
      : { rates: ratesOf(x) };

  // Every position with the show types that use it, and every show type as a show level with the rate it pays.
  const positionRows = positions.map((x) => ({
    id: x.id,
    name: x.name,
    ...assignmentRates(x),
    usedBy: showTypes.filter((t) => t.positions.some((p) => p.positionId === x.id)).map((t) => t.id),
  }));
  const levels = showTypes.map((t) => ({ id: t.id, name: t.name, color: t.color, basis: payBasis(t.name) }));
  return { positionRows, levels, rateOf, upcoming, recent, hourLimit };
}

type Data = Awaited<ReturnType<typeof profileData>>;

/** One shift as a date block, the time window, the game and position, and what it pays. */
function ShiftItem({ s, rateOf, link, aside }: { s: ShiftLine; rateOf: Data["rateOf"] | null; link: boolean; aside?: React.ReactNode }) {
  const d = toDate(s.startsAt);
  const rate: Rate | null = rateOf ? rateOf(s.positionId, s.showTypeId, s.eventId) : null;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="w-10 shrink-0 border-r border-slate-200 pr-3 text-center leading-tight">
        <p className="text-xs font-semibold text-slate-500">{MONTHS[d.getUTCMonth()]}</p>
        <p className="text-lg time">{d.getUTCDate()}</p>
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-medium time">
          {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
        </p>
        <p className="truncate text-slate-600">
          {link ? (
            <Link href={`/events/${s.eventId}`} className="hover:underline">
              {s.title}
            </Link>
          ) : (
            s.title
          )}{" "}
          · {s.positionName}
        </p>
        {rate != null && rate.cents > 0 && (
          <p className="text-xs text-slate-500 time">
            {rateLabel(rate)} · {money(payFor(rate, hoursBetween(s.startsAt, s.endsAt)))}
          </p>
        )}
      </div>
      {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
    </li>
  );
}

/**
 * Upcoming and recent shifts. `own` is the person's own page: no links to the
 * game pages (those are for schedulers), and no pay or Confirmed (Jake, 2026-10-14).
 */
export function ShiftSections({
  data,
  day,
  scheduleHref,
  own,
  showPay = false,
}: {
  data: Data;
  day: string;
  scheduleHref: string;
  own?: boolean;
  /** Administrators and the Payroll role see what each shift pays (security review, 2026-11-18). */
  showPay?: boolean;
}) {
  return (
    <>
      <section className="card">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h2 className="font-semibold">Upcoming shifts</h2>
          <Link href={scheduleHref} className="text-sm font-medium text-brand hover:underline">
            View Schedule
          </Link>
        </div>
        {data.upcoming.length ? (
          <ul className="divide-y divide-slate-100">
            {data.upcoming.map((s) => (
              <ShiftItem
                key={s.id}
                s={s}
                rateOf={own || !showPay ? null : data.rateOf}
                link={!own}
                aside={
                  <>
                    {s.startsAt.startsWith(day) && <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">Today</span>}
                    {!own && <SeenEye seenAt={s.seenAt} />}
                    {s.releasedAt ? (
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800 ring-1 ring-violet-200 ring-inset">
                        Released
                      </span>
                    ) : (
                      !own && <StatusBadge status={s.status} />
                    )}
                  </>
                }
              />
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-slate-500">No upcoming shifts.</p>
        )}
      </section>

      <section className="card">
        <h2 className="border-b border-slate-100 p-4 font-semibold">Recent shifts</h2>
        {data.recent.length ? (
          <ul className="divide-y divide-slate-100">
            {data.recent.map((s) => (
              <ShiftItem key={s.id} s={s} rateOf={own || !showPay ? null : data.rateOf} link={!own} />
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-slate-500">No shifts yet.</p>
        )}
      </section>
    </>
  );
}

/** A PSC's own hourly rate, paid on every shift instead of the position rates (Jake, 2026-10-15). */
export function PscRateSection({ person, editable }: { person: Person; editable: boolean }) {
  if (person.type !== "psc") return null;
  return (
    <section className="card">
      <h2 className="border-b border-slate-100 p-4 font-semibold">PSC rate</h2>
      <div className="space-y-3 p-4 text-sm">
        {editable ? (
          <PscRateForm personId={person.id} cents={person.pscRateCents} />
        ) : (
          <p className="font-medium">{person.pscRateCents == null ? "No special rate" : `${money(person.pscRateCents)} per hour`}</p>
        )}
        <p className="text-xs text-slate-500">
          When set, this hourly rate is what they&rsquo;re paid for every shift, in any position or show type, including linear and football games.
          Leave it blank to use their position rates.
        </p>
      </div>
    </section>
  );
}

/** The weekly hour limit, with this week's scheduled hours. Administrators get the 0–29 drop-down. */
export function HourLimitSection({ personId, data, editable }: { personId: number; data: Data; editable: boolean }) {
  const { own, fallback, limit, scheduled, left } = data.hourLimit;
  return (
    <section className="card">
      <h2 className="border-b border-slate-100 p-4 font-semibold">Hours limit</h2>
      <div className="space-y-3 p-4 text-sm">
        {editable ? (
          <HourLimitPicker personId={personId} own={own} fallback={fallback} />
        ) : (
          <p>
            <span className="font-medium">{limit == null ? "No weekly limit" : `${hrs(limit)} a week`}</span>
            {own == null && limit != null && <span className="text-slate-500"> (department default)</span>}
          </p>
        )}
        <div className="grid grid-cols-2 rounded-lg bg-slate-50 text-center">
          <div className="p-2">
            <p className="font-semibold time">{hrs(scheduled)}</p>
            <p className="text-xs text-slate-500">Scheduled this week</p>
          </div>
          <div className="border-l border-slate-200 p-2">
            <p className={`font-semibold time ${left != null && left < 0 ? "text-red-700" : ""}`}>
              {left == null ? "No limit" : left < 0 ? `${hrs(-left)} over` : hrs(left)}
            </p>
            <p className="text-xs text-slate-500">Left this week</p>
          </div>
        </div>
        <p className="text-xs text-slate-500">Weeks run {weekSpan()}. Released and open shifts are only offered when they fit in the hours left.</p>
      </div>
    </section>
  );
}

const NO_RATES = (): RateSet => Object.fromEntries(rateKinds().map((k) => [k, null])) as RateSet;

/** Position assignments: positions, each with its show levels. Read-only unless `editable`. */
export function AssignmentsSection({ person, data, editable }: { person: Person; data: Data; editable: boolean }) {
  return (
    <section className="card">
      <h2 className="border-b border-slate-100 p-4 font-semibold">
        Position assignments <span className="font-normal text-slate-500">({person.positionRates.length})</span>
      </h2>
      {paysNothing(person) && (
        <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">
          Full-time staff are paid $0 for shifts, whatever the rates below.
        </p>
      )}
      {/* Read-only shows no rates, so none are sent to the browser either (security review, 2026-11-18: pay is
          for administrators and the Payroll role). */}
      <PositionAssignments
        readOnly={!editable}
        personId={person.id}
        positions={editable ? data.positionRows : data.positionRows.map((p) => ({ ...p, rates: NO_RATES() }))}
        showTypes={data.levels}
        levelKeys={person.levelKeys}
        rates={person.positionRates.map((r) => ({ positionId: r.positionId, rates: editable ? ratesOf(r) : NO_RATES() }))}
      />
    </section>
  );
}
