import type { AuditEntry } from "@/lib/audit";
import { formatDay, formatTime } from "@/lib/time";

/** Activity entries, newest first: when, who, and what changed. */
export function ActivityList({ entries, empty = "Nothing yet." }: { entries: AuditEntry[]; empty?: string }) {
  if (!entries.length) return <p className="px-4 py-3 text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {entries.map((e) => (
        <li key={e.id} className="flex flex-wrap gap-x-3 gap-y-0.5 px-4 py-2.5">
          <span className="w-full shrink-0 text-xs text-slate-500 tabular-nums sm:w-36">
            {formatDay(e.at)} {formatTime(e.at)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="font-medium">{e.actorName ?? "System"}</span>
            <span className="text-slate-500"> · </span>
            <span className="text-slate-700">{e.summary.charAt(0).toUpperCase() + e.summary.slice(1)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
