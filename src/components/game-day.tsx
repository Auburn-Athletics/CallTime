import Link from "next/link";
import type { ShowType } from "@/db/schema";
import { coverage, type EventWithShifts } from "@/lib/data";
import { sportOf } from "@/lib/matchup-sports";
import { formatDay, formatShortDay, formatTime } from "@/lib/time";
import { Countdown } from "./countdown";
import { SportIcon } from "./sport-icon";
import { Initials, personColor } from "./ui";

// Game day look (Jake, 2026-11-02): the next game as a hero card on the Dashboard, and an employee's
// next shift as a lanyard credential.

/** Where a game is: counting down to call, crew called and waiting for air, or live. */
function phase(e: { callTime: string; startsAt: string; endsAt: string }, now: string) {
  if (now < e.callTime) return { label: "Next call", to: e.callTime, under: `until Call Time ${formatTime(e.callTime)}` };
  if (now < e.startsAt) return { label: "Crew called", to: e.startsAt, under: `until On air ${formatTime(e.startsAt)}` };
  return { label: "Live now", to: e.endsAt, under: `until off air ${formatTime(e.endsAt)}`, live: true };
}

/** The next game that isn't a training, Office Hours or already over. */
export function nextGame(events: EventWithShifts[], typeById: Map<number, ShowType>, now: string) {
  return (
    [...events]
      .filter((e) => e.endsAt > now && sportOf({ ...e, showTypeName: typeById.get(e.showTypeId ?? -1)?.name }) !== undefined)
      .sort((a, b) => a.callTime.localeCompare(b.callTime))[0] ??
    [...events]
      .filter((e) => e.endsAt > now && !/\btrain/i.test(typeById.get(e.showTypeId ?? -1)?.name ?? "") && !/office hours/i.test(e.title))
      .sort((a, b) => a.callTime.localeCompare(b.callTime))[0]
  );
}

/** `bare` drops the panel background, for when it shares the Dashboard's control strip with the clock. */
export function GameDayCard({
  event,
  showType,
  meId,
  now,
  bare = false,
}: {
  event: EventWithShifts;
  showType?: ShowType;
  meId: number;
  now: string;
  bare?: boolean;
}) {
  const p = phase(event, now);
  const sport = sportOf({ ...event, showTypeName: showType?.name });
  const crew = [...new Map(event.shifts.filter((s) => s.personId && s.personName).map((s) => [s.personId!, s.personName!])).entries()];
  const mine = event.shifts.find((s) => s.personId === meId);
  const c = coverage(event);
  const sameDay = event.callTime.slice(0, 10) === now.slice(0, 10);
  return (
    <Link
      href={`/events/${event.id}`}
      className={
        bare ? "block p-5 transition hover:bg-[rgb(255_255_255/0.04)]" : "gameday mb-6 block rounded-xl p-5 shadow-sm transition hover:shadow-lg"
      }
    >
      {/* The link's name is this short summary (the card's text is seen, not read out), so it includes no hidden label. */}
      <span className="sr-only">Next game: {event.title}</span>
      <div className="flex flex-wrap items-start justify-between gap-4" aria-hidden>
        <div className="min-w-0">
          <p className={`tally ${p.live ? "tally-live" : "tally-wait"} on-dark-label`}>
            {p.label}
            {showType && ` · ${showType.name}`}
          </p>
          <p
            className={`mt-2 flex items-center gap-2 font-display text-3xl leading-none font-extrabold tracking-wide uppercase ${bare ? "" : "sm:text-4xl"}`}
          >
            <SportIcon sport={sport} className="h-7 w-7 text-[#f5b37a]" />
            <span className="min-w-0">{event.title}</span>
          </p>
          <p className="on-dark-muted mt-1.5 text-sm">
            {[sameDay ? "Today" : formatDay(event.callTime), event.venue, event.outlet].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="text-right">
          <Countdown now={now} to={p.to} className={`score-digits block text-3xl ${bare ? "" : "sm:text-4xl"}`} />
          <span className="on-dark-muted text-xs font-semibold">{p.under}</span>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3" aria-hidden>
        <div className="flex items-center gap-3">
          {crew.length > 0 && (
            <span className="flex">
              {crew.slice(0, 6).map(([id, name]) => (
                <Initials key={id} id={id} name={name} size={32} className="-ml-2 ring-2 ring-[#13294b] first:ml-0" />
              ))}
              {crew.length > 6 && (
                <span className="-ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#475569] text-xs font-semibold ring-2 ring-[#13294b]">
                  +{crew.length - 6}
                </span>
              )}
            </span>
          )}
          <span className="on-dark-muted text-sm">
            {c.confirmed}/{c.total} confirmed{c.open > 0 && <span className="font-semibold text-[#fdba74]"> · {c.open} open</span>}
          </span>
        </div>
        {mine && (
          <span className="rounded-full bg-[rgb(255_255_255/0.12)] px-3 py-1 text-xs font-semibold">
            You: {mine.positionName} · {formatTime(mine.startsAt)}
          </span>
        )}
      </div>
    </Link>
  );
}

/** The season a date falls in, the way passes print it: August on starts the next one ("2026-27"). */
function season(day: string) {
  const y = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 7 ? y : y - 1;
  return `${start}-${String(start + 1).slice(2)}`;
}

/**
 * An employee's next shift as an event pass (Jake, 2026-11-05, from his own 2026-27 credential): navy card with
 * the lanyard stripes, the department's logo or name, a white panel with their photo, name and season, then
 * access bands for the game (white), their position (accent) and where (navy), and Call Time at the bottom.
 */
export function Credential({
  shift,
  now,
  department,
  logoUrl = null,
  person,
}: {
  shift: {
    eventId: number;
    title: string;
    positionName: string;
    startsAt: string;
    endsAt: string;
    gameStartsAt: string;
    venue: string | null;
    sport?: string | null;
    showTypeName?: string | null;
  };
  now: string;
  department: string | null;
  logoUrl?: string | null;
  person: { id: number; firstName: string; lastName: string; photoVersion?: string | null };
}) {
  const sameDay = shift.startsAt.slice(0, 10) === now.slice(0, 10);
  const sport = sportOf({ sport: shift.sport ?? null, title: shift.title, showTypeName: shift.showTypeName ?? undefined });
  return (
    <Link
      href={`/events/${shift.eventId}`}
      className="pass mx-auto mb-4 block max-w-sm md:mb-6 transition hover:-translate-y-0.5 hover:shadow-xl md:mx-0"
    >
      {/* The link's name is this short summary; the pass itself is seen, not read out. */}
      <span className="sr-only">
        Your next shift: {shift.positionName}, {shift.title}
      </span>
      <span className="pass-stripes pass-stripes-top" aria-hidden />
      <div className="flex items-center justify-between gap-3 px-4 pt-2 md:px-5 md:pt-3" aria-hidden>
        <span className="min-w-0">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt={department || "CallTime"} className="max-h-14 w-auto max-w-[10rem] object-contain" />
          ) : (
            <span className="block truncate font-display text-xl md:text-2xl leading-none font-extrabold tracking-wide uppercase">
              {department || "CallTime"}
            </span>
          )}
        </span>
        <span className="pass-date time shrink-0">{sameDay ? "TODAY" : formatShortDay(shift.startsAt).toUpperCase()}</span>
      </div>

      <div className="pass-panel relative mx-3 mt-2 flex gap-3 p-2 md:mx-4 md:mt-4 md:p-3" aria-hidden>
        <PassPhoto person={person} />
        <div className="min-w-0 flex-1 self-center">
          <p className="pass-first truncate">{person.firstName}</p>
          <p className="pass-last truncate">{person.lastName}</p>
          {/* Only a department that set its name: "CallTime" already heads the pass (walkthrough, 2026-11-13). */}
          {department && <p className="mt-1 truncate text-xs font-semibold text-[#334155]">{department}</p>}
          <p className="pass-season time mt-1 md:mt-2">{season(shift.startsAt.slice(0, 10))}</p>
        </div>
        <span className="pass-seal" aria-hidden>
          <SportIcon sport={sport} className="h-6 w-6" />
        </span>
      </div>

      <div className="mx-3 mt-2 overflow-hidden rounded-[3px] md:mt-4" aria-hidden>
        <p className="pass-band pass-band-light">{shift.title}</p>
        <p className="pass-band pass-band-accent">{shift.positionName}</p>
        <p className="pass-band pass-band-dark">{shift.venue || shift.showTypeName || "Call Time"}</p>
      </div>

      <dl className="grid grid-cols-3 gap-2 px-4 pt-2 pb-1 text-center md:px-5 md:pt-4 md:pb-2" aria-hidden>
        <div>
          <dt className="on-dark-label">Call</dt>
          <dd className="time text-lg font-semibold">{formatTime(shift.startsAt)}</dd>
        </div>
        <div>
          <dt className="on-dark-label">On air</dt>
          <dd className="time text-lg font-semibold">{formatTime(shift.gameStartsAt)}</dd>
        </div>
        <div>
          <dt className="on-dark-label">{now < shift.startsAt ? "Call in" : "Off"}</dt>
          <dd className="text-lg font-semibold">
            {now < shift.startsAt ? (
              <Countdown now={now} to={shift.startsAt} className="time" />
            ) : (
              <span className="time">{formatTime(shift.endsAt)}</span>
            )}
          </dd>
        </div>
      </dl>
      <span className="pass-stripes pass-stripes-bottom" aria-hidden />
    </Link>
  );
}

/** A square photo like a badge's, or big initials in the person's color. */
function PassPhoto({ person }: { person: { id: number; firstName: string; lastName: string; photoVersion?: string | null } }) {
  if (person.photoVersion)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/people/${person.id}/photo?v=${encodeURIComponent(person.photoVersion)}`}
        alt=""
        className="h-16 w-14 shrink-0 rounded-[2px] object-cover md:h-28 md:w-24"
      />
    );
  return (
    <span
      className="flex h-16 w-14 shrink-0 items-center justify-center rounded-[2px] font-display text-2xl font-bold text-white md:h-28 md:w-24 md:text-4xl"
      style={{ background: personColor(person.id) }}
      aria-hidden
    >
      {person.firstName[0]}
      {person.lastName[0]}
    </span>
  );
}
