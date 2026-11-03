import type { AuditEntry } from "@/lib/audit";
import { formatDay, formatTime } from "@/lib/time";

const said = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Activity entries, newest first: when, who, and what changed. With `byDay` (Admin settings › Activity, Jake
 * 2026-11-03) each day is a heading that opens and closes, with that day's changes under it; the newest day starts
 * open, or every day when `allOpen` (search results).
 */
export function ActivityList({
  entries,
  empty = "Nothing yet.",
  byDay = false,
  allOpen = false,
}: {
  entries: AuditEntry[];
  empty?: string;
  byDay?: boolean;
  allOpen?: boolean;
}) {
  if (!entries.length) return <p className="px-4 py-3 text-sm text-slate-500">{empty}</p>;
  if (!byDay)
    return (
      <ul className="divide-y divide-slate-100 text-sm">
        {entries.map((e) => (
          <li key={e.id} className="flex flex-wrap gap-x-3 gap-y-0.5 px-4 py-2.5">
            <span className="w-full shrink-0 text-xs text-slate-500 tabular-nums sm:w-36">
              {formatDay(e.at)} {formatTime(e.at)}
            </span>
            <Change e={e} />
          </li>
        ))}
      </ul>
    );
  const days: { on: string; entries: AuditEntry[] }[] = [];
  for (const e of entries) {
    const on = e.at.slice(0, 10);
    const last = days.at(-1);
    if (last?.on === on) last.entries.push(e);
    else days.push({ on, entries: [e] });
  }
  return (
    <div className="divide-y divide-slate-200">
      {days.map((d, i) => (
        <details key={d.on} open={allOpen || i === 0} className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 bg-slate-50 px-4 py-2 text-sm hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500 transition group-open:rotate-90" aria-hidden>
              <path d="M7.5 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="font-semibold">{formatDay(`${d.on} 00:00:00`)}</span>
            <span className="text-xs text-slate-500 tabular-nums">
              {d.entries.length} {d.entries.length === 1 ? "change" : "changes"}
            </span>
          </summary>
          <ul className="divide-y divide-slate-100 text-sm">
            {d.entries.map((e) => (
              <li key={e.id} className="flex gap-x-3 px-4 py-2.5">
                <span className="w-16 shrink-0 text-xs leading-5 text-slate-500 tabular-nums">{formatTime(e.at)}</span>
                <Change e={e} />
              </li>
            ))}
          </ul>
        </details>
      ))}
    </div>
  );
}

function Change({ e }: { e: AuditEntry }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="font-medium">{e.actorName ?? "System"}</span>
      <span className="text-slate-500"> · </span>
      <span className="text-slate-700">{said(e.summary)}</span>
    </span>
  );
}
