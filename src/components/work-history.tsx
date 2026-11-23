import Link from "next/link";
import type { HistoryShift } from "@/lib/data/work-history";
import { schoolYear } from "@/lib/achievement-rules";
import { formatNumericDate, formatTime } from "@/lib/time";

const hrs = (minutes: number) => `${(Math.round((minutes / 60) * 10) / 10).toLocaleString("en-US")} hrs`;

/**
 * Shifts Before CallTime (Import Work History, Jake 2026-11-23): shifts worked before CallTime, imported from
 * Humanity, by school year. On a person's profile and on My profile; also counted in the Work History PDF.
 * `importHref` is for administrators.
 */
export function WorkHistorySection({ rows, importHref }: { rows: HistoryShift[]; importHref?: string }) {
  if (!rows.length && !importHref) return null;
  const years = new Map<string, HistoryShift[]>();
  for (const r of rows) {
    const key = schoolYear(r.day).key;
    years.set(key, [...(years.get(key) ?? []), r]);
  }
  const total = rows.reduce((n, r) => n + r.minutes, 0);
  return (
    <section className="card scroll-mt-4" id="before-calltime">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
        <div>
          <h2 className="font-semibold">Shifts Before CallTime</h2>
          <p className="text-xs text-slate-500">
            {rows.length
              ? `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "shift" : "shifts"} · ${hrs(total)}, from ${rows[0].source}`
              : "Shifts worked before CallTime, from Humanity."}
          </p>
        </div>
        {importHref && (
          <Link href={importHref} className="text-sm font-medium text-brand hover:underline">
            Import Work History
          </Link>
        )}
      </div>
      {rows.length ? (
        <ul className="divide-y divide-slate-100">
          {[...years].map(([year, list]) => (
            <li key={year}>
              <details>
                <summary className="flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <span className="font-medium">{year} School Year</span>
                  <span className="text-slate-500 time">
                    {list.length} {list.length === 1 ? "shift" : "shifts"} · {hrs(list.reduce((n, r) => n + r.minutes, 0))}
                  </span>
                </summary>
                <ul className="max-h-80 divide-y divide-slate-50 overflow-y-auto border-t border-slate-100 bg-slate-50/50">
                  {list.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-1.5 text-xs">
                      <span className="min-w-0">
                        <span className="font-medium time">{formatNumericDate(`${r.day} 00:00:00`)}</span>
                        {r.startsAt && (
                          <span className="text-slate-500 time">
                            {" "}
                            · {formatTime(r.startsAt)}
                            {r.endsAt ? ` – ${formatTime(r.endsAt)}` : ""}
                          </span>
                        )}
                        <span className="block truncate text-slate-600">
                          {[r.title, r.positionName, r.showTypeName, r.location].filter(Boolean).join(" · ") || "Shift"}
                        </span>
                      </span>
                      <span className="shrink-0 text-slate-500 time">{hrs(r.minutes)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-4 text-sm text-slate-500">Nothing imported yet.</p>
      )}
    </section>
  );
}
