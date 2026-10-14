import Link from "next/link";
import { postOpenShifts } from "@/app/actions";
import { PageHeader, ShowTypeChip } from "@/components/ui";
import { type EventWithShifts, listEvents, listShowTypes } from "@/lib/data";
import { canSchedule, isAdmin, requirePage } from "@/lib/permissions";
import { addDays, formatDay, formatTime, nowLocal, today } from "@/lib/time";

export const metadata = { title: "Coverage" };

const SPANS = [7, 14, 28];

type Gap = { positionId: number; positionName: string; empty: number; posted: number; released: number };

/** Per position on a game: spots nobody is on, open shifts waiting for pickup, and released shifts waiting for a taker. */
function gapsOf(event: EventWithShifts, now: string): Gap[] {
  const out = new Map<number, Gap>();
  for (const s of event.shifts) {
    const g = out.get(s.positionId) ?? { positionId: s.positionId, positionName: s.positionName, empty: 0, posted: 0, released: 0 };
    if (!s.personId && !s.pickup) g.empty++;
    else if (!s.personId && s.pickup) g.posted++;
    else if (s.releasedAt && s.personId === s.releasedById && s.startsAt > now) g.released++;
    out.set(s.positionId, g);
  }
  return [...out.values()].filter((g) => g.empty || g.posted || g.released);
}

/**
 * Schedulers: every game coming up that still needs people, in one list.
 * Empty spots can be filled from the game, or posted as open shifts in one tap.
 */
export default async function CoveragePage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const viewer = await requirePage("scheduler");
  const days = SPANS.includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 14;
  const day = today();
  const now = nowLocal();
  const [events, showTypes] = await Promise.all([listEvents(day, addDays(day, days)), listShowTypes()]);
  const games = events
    .filter((e) => e.endsAt > now)
    .map((e) => ({ event: e, gaps: gapsOf(e, now).filter((g) => canSchedule(viewer, e.showTypeId, g.positionId)) }))
    .filter((x) => x.gaps.length);
  const total = (k: "empty" | "posted" | "released") => games.reduce((n, x) => n + x.gaps.reduce((m, g) => m + g[k], 0), 0);
  const byDay = new Map<string, typeof games>();
  for (const x of games) byDay.set(x.event.callTime.slice(0, 10), [...(byDay.get(x.event.callTime.slice(0, 10)) ?? []), x]);
  const admin = isAdmin(viewer);

  return (
    <>
      <Link href="/schedule" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Schedule
      </Link>
      <PageHeader
        title="Coverage"
        subtitle={`Games in the next ${days} days that still need people.`}
        actions={
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            {SPANS.map((n) => (
              <Link
                key={n}
                href={`/coverage?days=${n}`}
                className={`rounded-md px-3 py-1.5 ${n === days ? "bg-brand font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {n} days
              </Link>
            ))}
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-3 gap-3">
        {[
          ["Empty spots", total("empty"), "text-amber-700"],
          ["Open shifts not picked up", total("posted"), "text-sky-700"],
          ["Released, waiting for a taker", total("released"), "text-violet-700"],
        ].map(([label, n, color]) => (
          <div key={label} className="card p-4">
            <p className={`text-2xl font-semibold tabular-nums ${n ? color : "text-slate-400"}`}>{n}</p>
            <p className="text-xs text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      {games.length === 0 ? (
        <div className="card p-6 text-center text-slate-500">Every game in the next {days} days is covered.</div>
      ) : (
        <div className="space-y-6">
          {[...byDay].map(([d, list]) => (
            <section key={d}>
              <h2 className="mb-2 text-sm font-semibold text-slate-600">{formatDay(`${d} 00:00:00`)}</h2>
              <ul className="space-y-3">
                {list.map(({ event, gaps }) => (
                  <li key={event.id} className="card">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                      <div>
                        <Link href={`/events/${event.id}`} className="font-medium hover:underline">
                          {event.title}
                        </Link>
                        <p className="text-xs text-slate-500">
                          Call {formatTime(event.callTime)} · {formatTime(event.startsAt)} – {formatTime(event.endsAt)}
                          {event.venue && ` · ${event.venue}`}
                        </p>
                      </div>
                      <ShowTypeChip showType={showTypes.find((t) => t.id === event.showTypeId)} />
                    </div>
                    <ul className="divide-y divide-slate-100 text-sm">
                      {gaps.map((g) => (
                        <li key={g.positionId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
                          <span className="min-w-32 font-medium">{g.positionName}</span>
                          <span className="flex flex-1 flex-wrap gap-x-3 text-xs">
                            {g.empty > 0 && <span className="font-medium text-amber-700">{g.empty} empty</span>}
                            {g.posted > 0 && <span className="text-sky-700">{g.posted} open for pickup</span>}
                            {g.released > 0 && <span className="text-violet-700">{g.released} released</span>}
                          </span>
                          {g.empty > 0 && (
                            <span className="flex items-center gap-3">
                              <Link href={`/events/${event.id}`} className="text-xs font-medium text-brand hover:underline">
                                Select crew
                              </Link>
                              <form action={postOpenShifts}>
                                <input type="hidden" name="eventId" value={event.id} />
                                <input type="hidden" name="positionId" value={g.positionId} />
                                <button
                                  className="text-xs font-medium text-brand hover:underline"
                                  title={
                                    admin
                                      ? "Crew who are qualified and free are notified and can pick them up"
                                      : "They go out to crew once an administrator publishes"
                                  }
                                >
                                  Post as open {g.empty === 1 ? "shift" : "shifts"}
                                </button>
                              </form>
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
