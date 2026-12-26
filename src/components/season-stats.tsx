import type { SeasonStats } from "@/lib/season-stats";
import { SPORTS } from "@/lib/matchup-sports";
import { formatShortDay } from "@/lib/time";
import { CountUp } from "./count-up";
import { SportIcon } from "./sport-icon";

/** A person's season so far as a credential-style card (Jake, 2026-11-03). */
export function SeasonStatsCard({ stats, name, badges }: { stats: SeasonStats; name: string; badges: number }) {
  const tiles = [
    { label: "Games", value: stats.games },
    { label: "Shifts", value: stats.shifts },
    { label: "Hours", value: stats.hours, decimals: Number.isInteger(stats.hours) ? 0 : 1 },
    { label: "Badges", value: badges },
  ];
  return (
    <section id="season" aria-label={`${name}'s ${stats.label}`} className="card mb-6 scroll-mt-4 overflow-hidden">
      <div className="credential-top flex flex-wrap items-baseline justify-between gap-2 px-4 sm:px-6 py-3">
        <h2 className="font-display text-2xl font-bold tracking-wide">{stats.label}</h2>
        <span className="text-sm opacity-85">{stats.first ? `First game ${formatShortDay(stats.first)}` : "No games worked yet this season"}</span>
      </div>
      <dl className="grid grid-cols-2 divide-slate-100 sm:grid-cols-4 sm:divide-x">
        {tiles.map((t) => (
          <div key={t.label} className="px-4 sm:px-6 py-4">
            <dt className="font-score text-xs tracking-widest text-slate-500 uppercase">{t.label}</dt>
            <dd className="font-display text-4xl leading-tight font-extrabold">
              {/* Only Badges counts up; hours and shifts show as they are (review, 2026-11-26). */}
              {t.label === "Badges" ? <CountUp value={t.value} decimals={t.decimals} /> : t.value.toFixed(t.decimals ?? 0)}
            </dd>
          </div>
        ))}
      </dl>
      {(stats.topPosition || stats.sports.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-slate-100 px-4 sm:px-6 py-4 text-sm">
          {stats.topPosition && (
            <p>
              <span className="text-slate-500">Most worked: </span>
              <span className="font-semibold">{stats.topPosition.name}</span>
              <span className="text-slate-500">
                {" "}
                ({stats.topPosition.count}
                {stats.positions > 1 ? ` of ${stats.shifts}, ${stats.positions} positions in all` : ""})
              </span>
            </p>
          )}
          {stats.sports.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Games by sport">
              {stats.sports.map((s) => (
                <li key={s.label} className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 font-medium">
                  <SportIcon sport={SPORTS.find((x) => x.key === s.key)} className="h-4 w-4 text-accent" />
                  {s.label} <span className="text-slate-500 time">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
