import Link from "next/link";
import type { ShowType } from "@/db/schema";
import { coverage, type EventWithShifts } from "@/lib/data";
import { sportOf } from "@/lib/matchup-sports";
import { formatDay, formatShortDay, formatTime } from "@/lib/time";
import { Countdown } from "./countdown";
import { SportIcon } from "./sport-icon";
import { Initials } from "./ui";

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
      aria-label={`Next game: ${event.title}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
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
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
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

/** An employee's next shift as the credential they wear on the lanyard. */
export function Credential({
  shift,
  now,
  department,
}: {
  shift: { eventId: number; title: string; positionName: string; startsAt: string; endsAt: string; gameStartsAt: string; venue: string | null };
  now: string;
  department: string;
}) {
  const sameDay = shift.startsAt.slice(0, 10) === now.slice(0, 10);
  return (
    <Link
      href={`/events/${shift.eventId}`}
      className="card mx-auto mb-6 block max-w-sm overflow-hidden !rounded-2xl shadow-lg transition hover:shadow-xl md:mx-0"
      aria-label={`Your next shift: ${shift.positionName}, ${shift.title}`}
    >
      <div className="credential-top flex items-center justify-between px-4 py-2.5">
        <span className="min-w-0 truncate font-display text-lg font-bold tracking-wider uppercase">{department}</span>
        <span className="shrink-0 text-sm font-semibold">{sameDay ? "Today" : formatShortDay(shift.startsAt)}</span>
      </div>
      <div className="flex justify-center pt-2 pb-1">
        <span className="h-2 w-12 rounded-full bg-slate-200" aria-hidden />
      </div>
      <p className="credential-role px-3 py-1.5 text-center font-display text-3xl font-extrabold tracking-wide uppercase">{shift.positionName}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4">
        <div className="col-span-2">
          <dt className="font-score text-[10px] tracking-widest text-slate-500 uppercase">Game</dt>
          <dd className="font-semibold">{shift.title}</dd>
        </div>
        <div>
          <dt className="font-score text-[10px] tracking-widest text-slate-500 uppercase">Call Time</dt>
          <dd className="time font-semibold">{formatTime(shift.startsAt)}</dd>
        </div>
        <div>
          <dt className="font-score text-[10px] tracking-widest text-slate-500 uppercase">On air</dt>
          <dd className="time font-semibold">{formatTime(shift.gameStartsAt)}</dd>
        </div>
        {shift.venue && (
          <div className="col-span-2">
            <dt className="font-score text-[10px] tracking-widest text-slate-500 uppercase">Where</dt>
            <dd className="font-semibold">{shift.venue}</dd>
          </div>
        )}
        {now < shift.startsAt && (
          <div className="col-span-2 flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm text-slate-500">Call Time in</span>
            <Countdown now={now} to={shift.startsAt} className="font-score text-lg font-bold text-accent" />
          </div>
        )}
      </dl>
    </Link>
  );
}
