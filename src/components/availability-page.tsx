import Link from "next/link";
import { AvailabilityWeek, type DayEntry } from "@/components/availability-week";
import { CopyWeek } from "@/components/copy-week";
import { formatShortDay } from "@/lib/time";
import { ImportClasses } from "@/components/import-classes";

/** The calendar, the week of unavailable times, and the list of repeating times. */
export function AvailabilityBody({
  base,
  query,
  today,
  person,
  token,
  week,
}: {
  base: string;
  query: string;
  today: string;
  person: { id: number; name: string };
  token?: string;
  week: {
    days: string[];
    entries: Record<string, DayEntry[]>;
    repeating: { id: number; time: string; repeat: string; notes: string | null }[];
    prev: string;
    next: string;
    due: { month: string; monthName: string; dueText: string; done: boolean; countdown: string; daysLeft: number } | null;
    copy: { through: string; count: number } | null;
  };
}) {
  const link = (d: string) => `${base}?${query}${query ? "&" : ""}date=${d}`;
  return (
    <div className="min-w-0">
      {week.due && (
        // The due date and whether it's in, right on the page (Jake, 2026-11-26).
        <div
          className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-sm ${week.due.done ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
        >
          <span className="font-semibold">
            {week.due.monthName} availability is due by the end of the day on {week.due.dueText}
            {week.due.done ? "." : ` (${week.due.countdown}).`}
          </span>
          <span>
            {week.due.done
              ? "Done. You can still change it."
              : `Not put in yet. Add the times ${token ? "you" : person.name.split(" ")[0]} can't work in ${week.due.monthName}${token ? ", or skip it if you can work any time" : ""}.`}
          </span>
          {!week.days.some((d) => d.startsWith(week.due!.month)) && (
            <Link href={link(`${week.due.month}-01`)} className="font-semibold underline underline-offset-2">
              Go to {week.due.monthName}
            </Link>
          )}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Link href={link(week.prev)} className="btn-secondary px-3" aria-label="Previous week">
          ‹
        </Link>
        <Link href={link(today)} className="btn-secondary">
          This week
        </Link>
        <Link href={link(week.next)} className="btn-secondary px-3" aria-label="Next week">
          ›
        </Link>
        <h2 className="ml-1 font-semibold">
          {formatShortDay(`${week.days[0]} 00:00:00`)} – {formatShortDay(`${week.days[6]} 00:00:00`)}, {week.days[6].slice(0, 4)}
        </h2>
      </div>
      <p className="mb-3 text-sm text-slate-500">Tap a day to add a time. Blue cards are shifts already on the schedule.</p>
      <AvailabilityWeek days={week.days} today={today} entries={week.entries} person={person} token={token} />
      {week.copy && (
        <div className="mt-3">
          <CopyWeek
            weekStart={week.days[0]}
            through={week.copy.through}
            throughLabel={formatShortDay(`${week.copy.through} 00:00:00`)}
            count={week.copy.count}
            personId={person.id}
            token={token}
          />
        </div>
      )}

      <section className="card mt-6">
        <h2 className="border-b border-slate-100 p-4 font-semibold">Repeating times</h2>
        <ImportClasses personId={person.id} token={token} prompt={!week.repeating.length} />
        {week.repeating.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {week.repeating.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
                <span className="font-medium">{r.time}</span>
                <span className="text-slate-600">
                  {r.repeat}
                  {r.notes && <span className="text-slate-500"> · {r.notes}</span>}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-4 text-sm text-slate-500">None yet. Use Import Classes, or pick days under Repeat on when adding a time.</p>
        )}
      </section>
    </div>
  );
}
