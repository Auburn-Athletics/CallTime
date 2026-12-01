import Link from "next/link";
import { dateLocale, formatShortDay, formatTime } from "@/lib/time";
import { TEAM_HOURS, type teamAvailabilityWeek } from "./week-data";

type Team = Awaited<ReturnType<typeof teamAvailabilityWeek>>;

const hourLabel = (h: number) => (h % 24 === 0 ? "12 AM" : h === 12 ? "12 PM" : h < 12 ? `${h} AM` : `${h - 12} PM`);
const dayLabel = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** The All employees view (administrators and Full-Time Staff): when the most people are free this week, and who is unavailable each day. */
export function TeamAvailability({
  team,
  today,
  query = "person=all",
  picked = false,
}: {
  team: Team;
  today: string;
  query?: string;
  picked?: boolean;
}) {
  const link = (d: string) => `/availability?${query}&date=${d}`;
  // Shade by where a count sits between the week's lowest and highest, so small differences still show.
  const counts = Object.values(team.grid).flat();
  const [low, high] = [Math.min(...counts), Math.max(...counts)];
  const share = (n: number) => (high > low ? (n - low) / (high - low) : 1);
  const conflictCells = Object.values(team.conflicts).flat();
  const conflictCount = conflictCells.filter((c) => c.length).length;
  const conflictNames = [...new Set(conflictCells.flat())].sort();
  const gameHours = Object.values(team.gameGrid).flat().filter(Boolean).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={link(team.prev)} className="btn-secondary px-3" aria-label="Previous week">
          ‹
        </Link>
        <Link href={link(today)} className="btn-secondary">
          This week
        </Link>
        <Link href={link(team.next)} className="btn-secondary px-3" aria-label="Next week">
          ›
        </Link>
        <h2 className="ml-1 font-semibold">
          {formatShortDay(`${team.days[0]} 00:00:00`)} – {formatShortDay(`${team.days[6]} 00:00:00`)}, {team.days[6].slice(0, 4)}
        </h2>
      </div>
      {/* Weeks with games stand out (Nov 27 list, Jake), so it's quick to jump to the ones that matter. */}
      <nav aria-label="Weeks" className="-mt-3 flex gap-1.5 overflow-x-auto pb-1">
        {team.weeks.map((w) => {
          const here = w.start === team.days[0];
          return (
            <Link
              key={w.start}
              href={link(w.start)}
              aria-current={here ? "page" : undefined}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs ring-1 ring-inset ${
                here
                  ? "bg-slate-900 font-semibold text-white ring-slate-900"
                  : w.games
                    ? "bg-sky-50 font-medium text-sky-900 ring-sky-200 hover:bg-sky-100"
                    : "text-slate-600 ring-slate-200 hover:bg-slate-50"
              }`}
            >
              {formatShortDay(`${w.start} 00:00:00`)}
              <span className="ml-1">· {w.games ? `${w.games} ${w.games === 1 ? "game" : "games"}` : "no games"}</span>
            </Link>
          );
        })}
      </nav>

      <GameCoverage team={team} picked={picked} />

      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Free by Hour</h2>
          <p className="text-sm text-slate-500">
            How many of the {team.total} {picked ? "employees you picked" : "active employees"} are free each hour, counting their unavailable times,
            days off and approved leave. Darker is more people free. A blue outline marks hours with a game; a red outline and ! mark hours where
            someone is scheduled but unavailable.
          </p>
          {conflictCount > 0 ? (
            <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="status">
              {conflictCount} {conflictCount === 1 ? "hour has" : "hours have"} someone scheduled while unavailable: {conflictNames.join(", ")}.
            </p>
          ) : (
            gameHours > 0 && <p className="mt-2 text-sm text-emerald-800">No one is scheduled during their unavailable times this week.</p>
          )}
        </div>
        {team.total ? (
          <>
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Free people by hour">
              <table data-nosort className="w-full min-w-[36rem] border-separate border-spacing-0.5 p-3 text-center text-xs time">
                <thead>
                  <tr>
                    <th className="w-16">
                      <span className="sr-only">Time</span>
                    </th>
                    {team.days.map((d) => (
                      <th key={d} className={`px-1 py-1 font-medium ${d === today ? "text-accent" : "text-slate-500"}`}>
                        {dayLabel(d).replace(/,.*/, "")}
                        <span className="block font-normal">{dayLabel(d).split(", ")[1]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {TEAM_HOURS.map((h, i) => (
                    <tr key={h}>
                      <th className="pr-2 text-right font-normal whitespace-nowrap text-slate-500">{hourLabel(h)}</th>
                      {team.days.map((d) => {
                        const n = team.grid[d][i];
                        const s = share(n);
                        const games = team.gameGrid[d][i];
                        const clash = team.conflicts[d][i];
                        const ring = clash.length ? "ring-2 ring-inset ring-red-600" : games ? "ring-2 ring-inset ring-sky-500" : "";
                        const extra = `${games ? ` · ${games} ${games === 1 ? "game" : "games"}` : ""}${clash.length ? ` · scheduled but unavailable: ${clash.join(", ")}` : ""}`;
                        return (
                          <td
                            key={d}
                            title={`${dayLabel(d)} ${hourLabel(h)}: ${n} of ${team.total} free${extra}`}
                            className={`rounded px-1 py-1 ${ring} ${s > 0.6 ? "font-semibold text-white" : "text-slate-700"}`}
                            style={{ background: heat(s) }}
                          >
                            {n}
                            {clash.length > 0 && <span aria-hidden>!</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="p-4 text-sm text-slate-500">No active employees yet.</p>
        )}
      </section>

      <section className="card">
        <h2 className="border-b border-slate-100 p-4 font-semibold">Who&apos;s unavailable</h2>
        <ul className="divide-y divide-slate-100">
          {team.days.map((d) => (
            <li key={d} className="px-4 py-3">
              <p className={`text-sm font-semibold ${d === today ? "text-accent" : ""}`}>{dayLabel(d)}</p>
              {team.unavailable[d].length ? (
                <ul className="mt-1 grid gap-x-6 gap-y-0.5 text-sm sm:grid-cols-2">
                  {team.unavailable[d].map((u, i) => (
                    <li key={i} className="flex justify-between gap-3">
                      <Link href={`/availability?person=${u.personId}&date=${d}`} className="truncate hover:underline">
                        {u.name}
                      </Link>
                      <span className="shrink-0 text-slate-500">{u.label}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-0.5 text-sm text-slate-500">Everyone is available.</p>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * Free at Game Times (review, Jake 2026-11-26): each game this week with each position's empty spots and how many
 * qualified people are free at its call time. Red when there aren't enough free to fill the spots, amber when it's
 * exactly enough, green otherwise. Filled positions fold into one line so the open ones stand out.
 */
function GameCoverage({ team, picked }: { team: Team; picked: boolean }) {
  return (
    <section className="card">
      <div className="border-b border-slate-100 p-4">
        <h2 className="font-semibold">Free at Game Times</h2>
        <p className="text-sm text-slate-500">
          For each game from today on, how many {picked ? "of the employees you picked" : "people"} are qualified and free at call time for each
          position with empty spots.
        </p>
      </div>
      {team.games.length ? (
        <ul className="divide-y divide-slate-100">
          {team.games.map((g) => {
            const openings = g.positions.filter((p) => p.open > 0);
            const filled = g.positions.length - openings.length;
            return (
              <li key={g.id} className="px-4 py-3">
                <p className="text-sm">
                  <Link href={`/events/${g.id}`} className="font-semibold hover:underline">
                    {g.title}
                  </Link>
                  <span className="text-slate-500">
                    {" "}
                    · {dayLabel(g.day)}, call <span className="time">{formatTime(g.callTime)}</span>
                  </span>
                </p>
                {openings.length ? (
                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                    {openings.map((p) => (
                      <li key={p.positionId} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone(p)}`}>
                        {p.name}: {p.free} free · {p.open} open
                      </li>
                    ))}
                    {filled > 0 && <li className="px-1 py-0.5 text-xs text-slate-500">{filled} filled</li>}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-xs text-emerald-700">All {g.positions.length} positions filled</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-4 text-sm text-slate-500">No games left this week.</p>
      )}
    </section>
  );
}

function tone(p: { free: number; open: number }) {
  if (p.free < p.open) return "bg-red-50 text-red-800 ring-red-200";
  if (p.free === p.open) return "bg-amber-50 text-amber-900 ring-amber-200";
  return "bg-emerald-50 text-emerald-800 ring-emerald-200";
}

/**
 * A cell's green for the share of people free. Light cells keep dark numbers; from 60% up the cell is a solid
 * dark green so white numbers pass the 4.5:1 contrast rule (it was 3.4:1 before, Jake 2026-11-13).
 */
function heat(s: number) {
  if (s <= 0.6) return `rgba(5, 150, 105, ${0.08 + s * 0.85})`;
  const t = (s - 0.6) / 0.4; // emerald-700 to emerald-900
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(4, 6)}, ${mix(120, 78)}, ${mix(87, 59)})`;
}
