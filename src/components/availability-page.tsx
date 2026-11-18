import Link from "next/link";
import { AvailabilityWeek, type DayEntry } from "@/components/availability-week";
import { MiniCalendar } from "@/components/mini-calendar";
import { formatShortDay } from "@/lib/time";
import { ImportClasses } from "@/components/import-classes";

/** The calendar, the week of unavailable times, and the list of repeating times. */
export function AvailabilityBody({
  base,
  query,
  date,
  today,
  person,
  token,
  week,
}: {
  base: string;
  query: string;
  date: string;
  today: string;
  person: { id: number; name: string };
  token?: string;
  week: {
    days: string[];
    entries: Record<string, DayEntry[]>;
    repeating: { id: number; time: string; repeat: string; notes: string | null }[];
    prev: string;
    next: string;
  };
}) {
  const link = (d: string) => `${base}?${query}${query ? "&" : ""}date=${d}`;
  return (
    <div className="lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start lg:gap-6">
      <aside aria-label="Calendar" className="mb-4 hidden lg:block">
        <MiniCalendar selected={date} today={today} view="week" base={base} weekOnly person={token ? undefined : person.id} />
        <p className="mt-3 text-xs text-slate-500">
          Pick a day on the week to add a time {token ? "you're" : `${person.name.split(" ")[0]} is`} not available.
        </p>
      </aside>
      <div className="min-w-0">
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
        <AvailabilityWeek days={week.days} today={today} entries={week.entries} person={person} token={token} />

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
    </div>
  );
}
