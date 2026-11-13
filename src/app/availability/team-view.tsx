import Link from "next/link";
import { dateLocale, formatShortDay } from "@/lib/time";
import { TEAM_HOURS, type teamAvailabilityWeek } from "./week-data";

type Team = Awaited<ReturnType<typeof teamAvailabilityWeek>>;

const hourLabel = (h: number) => (h % 24 === 0 ? "12 AM" : h === 12 ? "12 PM" : h < 12 ? `${h} AM` : `${h - 12} PM`);
const dayLabel = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** Administrators' All employees view: when the most people are free this week, and who is unavailable each day. */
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

      <section className="card">
        <div className="border-b border-slate-100 p-4">
          <h2 className="font-semibold">Most available times</h2>
          <p className="text-sm text-slate-500">
            How many of the {team.total} {picked ? "employees you picked" : "active employees"} are free each hour, counting their unavailable times,
            days off and approved leave. Darker is more people free.
          </p>
        </div>
        {team.total ? (
          <>
            <ol className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {team.best.map((w, i) => (
                <li key={`${w.day}-${w.from}`} className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold">
                      {dayLabel(w.day)}, {hourLabel(w.from)} – {hourLabel(w.to)}
                    </span>
                    <span className="text-emerald-800">
                      {w.count} of {team.total} free
                    </span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="overflow-x-auto border-t border-slate-100" tabIndex={0} role="region" aria-label="Free people by hour">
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
                        return (
                          <td
                            key={d}
                            title={`${dayLabel(d)} ${hourLabel(h)}: ${n} of ${team.total} free`}
                            className={`rounded px-1 py-1 ${s > 0.6 ? "font-semibold text-white" : "text-slate-700"}`}
                            style={{ background: heat(s) }}
                          >
                            {n}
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
 * A cell's green for the share of people free. Light cells keep dark numbers; from 60% up the cell is a solid
 * dark green so white numbers pass the 4.5:1 contrast rule (it was 3.4:1 before, Jake 2026-11-13).
 */
function heat(s: number) {
  if (s <= 0.6) return `rgba(5, 150, 105, ${0.08 + s * 0.85})`;
  const t = (s - 0.6) / 0.4; // emerald-700 to emerald-900
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(4, 6)}, ${mix(120, 78)}, ${mix(87, 59)})`;
}
