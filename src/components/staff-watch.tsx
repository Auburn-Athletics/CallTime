import Link from "next/link";
import { Avatar, Empty } from "@/components/ui";
import { CLOSE_TO_LIMIT_HOURS, IDLE_DAYS, type CloseToLimit, type Idle } from "@/lib/data/staff-watch";
import { formatShortDay, timeSince } from "@/lib/time";

const hrs = (n: number) => `${+n.toFixed(2)} hrs`;

/** Close to Hour Limits (Jake, 2026-11-13): this week's scheduled hours against each person's weekly limit. */
export function CloseToLimitsPanel({ rows, weekOf }: { rows: CloseToLimit[]; weekOf: string }) {
  if (!rows.length) return <Empty compact>No one is within {CLOSE_TO_LIMIT_HOURS} hours of their weekly limit this week.</Empty>;
  return (
    <div className="card">
      <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        Week of {formatShortDay(`${weekOf} 00:00:00`)} · scheduled hours, within {CLOSE_TO_LIMIT_HOURS} hours of the limit or over it
      </p>
      <ul className="divide-y divide-slate-100">
        {rows.map(({ person: p, hours, limit }) => {
          const over = hours > limit + 1e-9;
          return (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <Avatar person={p} size={32} />
              <Link href={`/staff/${p.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                {p.lastName}, {p.firstName}
              </Link>
              <span className={`shrink-0 time ${over ? "font-semibold text-red-700" : "text-amber-800"}`}>
                {hrs(hours)} of {limit}
                {over && " (over)"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** No Shift in 2+ Weeks (Jake, 2026-11-13): who hasn't been on a shift lately, with how many shifts they were unavailable for. */
export function IdlePanel({ rows, day }: { rows: Idle[]; day: string }) {
  if (!rows.length) return <Empty compact>Everyone has had a shift in the last {IDLE_DAYS / 7} weeks.</Empty>;
  return (
    <div className="card">
      <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        No shift in the last {IDLE_DAYS} days. Each row shows how many of the games and events in that time the person was unavailable for.
      </p>
      <ul className="divide-y divide-slate-100">
        {rows.map(({ person: p, lastShift, nextShift, unavailableFor, eventCount }) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <Avatar person={p} size={32} />
            <div className="min-w-0 flex-1">
              <Link href={`/staff/${p.id}`} className="block truncate font-medium hover:underline">
                {p.lastName}, {p.firstName}
              </Link>
              <span className="block text-xs text-slate-500">
                Unavailable for {unavailableFor} of {eventCount} {eventCount === 1 ? "shift" : "shifts"}
                {nextShift && <> · Next shift {formatShortDay(nextShift)}</>}
              </span>
            </div>
            <span className="shrink-0 text-right text-slate-600">
              {lastShift ? (
                <>
                  Last shift {formatShortDay(lastShift)}
                  <span className="block text-xs text-slate-500">{timeSince(lastShift.slice(0, 10), day)} ago</span>
                </>
              ) : (
                "No shifts yet"
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
