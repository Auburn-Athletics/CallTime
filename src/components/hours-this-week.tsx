import { addDays, formatHours, formatShortDay, weekStart } from "@/lib/time";
import { CLOSE_TO_LIMIT_HOURS } from "@/lib/data/staff-watch";

const hrs = formatHours;

/**
 * Hours This Week on an employee's Dashboard (Jake, 2026-11-17): their scheduled hours this week against their weekly
 * limit, so they know why a pickup isn't offered. Hours only, never pay. Hidden with no limit and no hours.
 */
export function HoursThisWeek({ scheduled, limit, day }: { scheduled: number; limit: number | null; day: string }) {
  if (limit == null && scheduled <= 0) return null;
  // Which week it counts, "Dec 6 – 12" (walkthrough, Dec 7), in the department's week.
  const from = weekStart(day);
  const to = addDays(from, 6);
  const start = formatShortDay(`${from} 00:00:00`);
  const end = formatShortDay(`${to} 00:00:00`);
  const week = from.slice(5, 7) === to.slice(5, 7) && !/^\d/.test(end) ? `${start} – ${end.replace(/^\D+/, "")}` : `${start} – ${end}`;
  const over = limit != null && scheduled > limit + 1e-9;
  const close = limit != null && !over && scheduled >= limit - CLOSE_TO_LIMIT_HOURS && scheduled > 0;
  const pct = limit ? Math.min(100, (scheduled / limit) * 100) : 0;
  const bar = over ? "bg-red-600" : close ? "bg-amber-500" : "bg-brand";
  return (
    <section aria-label="Hours this week" className="card mt-4 px-4 py-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <p>
          <span className="time text-lg font-semibold">{hrs(scheduled)}</span>
          {limit != null && <span className="text-slate-600"> of {limit}</span>} hours this week
          <span className="text-slate-500 time">, {week}</span>
        </p>
        {limit != null && (
          <p className={`shrink-0 text-xs ${over ? "font-semibold text-red-700" : close ? "text-amber-800" : "text-slate-500"}`}>
            {over ? `${hrs(scheduled - limit)} over your limit` : `${hrs(limit - scheduled)} left`}
          </p>
        )}
      </div>
      {limit != null && (
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={Math.round(scheduled * 100) / 100}
          aria-label="Scheduled hours this week"
        >
          <div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} />
        </div>
      )}
      {(close || over) && <p className="mt-2 text-xs text-slate-500">Open shifts that would put you over your limit aren&rsquo;t offered to you.</p>}
    </section>
  );
}
