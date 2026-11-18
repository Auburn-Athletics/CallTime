"use client";

import Link from "next/link";
import { useState } from "react";
import { weekdayHeaders, weekStartsOn } from "@/lib/time";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The six weeks that show a month (starting on the department's week start day), as YYYY-MM-DD strings. */
export function monthWeeks(year: number, month: number): string[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const start = new Date(first);
  start.setUTCDate(1 - ((first.getUTCDay() - weekStartsOn() + 7) % 7));
  return Array.from({ length: 6 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + w * 7 + d);
      return iso(day);
    }),
  );
}

/**
 * A small month calendar for jumping around the schedule: pick a month and
 * year from the dropdowns or arrows, tap a day to see that day, or tap the
 * arrow at the start of a row to see that whole week.
 */
export function MiniCalendar({
  selected,
  today,
  view,
  f,
  person,
  span,
  base = "/schedule",
  weekOnly,
}: {
  selected: string;
  today: string;
  view: string;
  f?: string;
  person?: number;
  /** Day, Week or Month on the crew views (Positions, Employees, List). */
  span?: string;
  /** The page the links open, for calendars outside the Schedule tab. */
  base?: string;
  /** Every day link opens its whole week, like the Availability tab. */
  weekOnly?: boolean;
}) {
  const [year, setYear] = useState(Number(selected.slice(0, 4)));
  const [month, setMonth] = useState(Number(selected.slice(5, 7)) - 1);
  const weeks = monthWeeks(year, month);
  const thisYear = Number(today.slice(0, 4));
  const years = Array.from({ length: 7 }, (_, i) => thisYear - 3 + i);
  if (!years.includes(year)) years.push(year);
  years.sort();

  // The positions, employees, and list views stay put and jump to the picked week.
  const keepView = weekOnly || ["positions", "employees", "list"].includes(view);
  const href = (v: string, date: string, spanned = span) =>
    `${base}?view=${v}&date=${date}${f ? `&f=${encodeURIComponent(f)}` : ""}${person ? `&person=${person}` : ""}${spanned ? `&span=${spanned}` : ""}`;
  // Month at a Glance (Jake, 2026-11-03): the month calendar, or on a crew view that view for the whole month.
  const crewView = !weekOnly && keepView;
  const glance = crewView ? href(view, `${year}-${pad(month + 1)}-01`, "month") : href("month", `${year}-${pad(month + 1)}-01`);
  const glanceOn = (crewView ? span === "month" : view === "month") && selected.slice(0, 7) === `${year}-${pad(month + 1)}`;
  const step = (dir: 1 | -1) => {
    const m = month + dir;
    setMonth((m + 12) % 12);
    if (m < 0) setYear(year - 1);
    if (m > 11) setYear(year + 1);
  };
  const selectedWeek = view === "week" || keepView ? weeks.find((w) => w.includes(selected)) : undefined;

  return (
    <div className="card p-3 select-none">
      <div className="mb-2 flex items-center gap-1">
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="min-w-0 flex-1 rounded-md border-0 bg-transparent py-1 pr-6 pl-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          aria-label="Month"
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="rounded-md border-0 bg-transparent py-1 pr-6 pl-1 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          aria-label="Year"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => step(-1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label="Previous month"
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label="Next month"
        >
          ›
        </button>
      </div>

      <table data-nosort className="w-full text-center text-sm">
        <thead>
          <tr className="text-xs text-slate-500">
            <th className="w-6">
              <span className="sr-only">Week</span>
            </th>
            {weekdayHeaders()
              .map((d) => d[0])
              .map((d, i) => (
                <th key={i} className="pb-1 font-medium">
                  {d}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => {
            const isSelectedWeek = week === selectedWeek;
            return (
              <tr key={week[0]} className={isSelectedWeek ? "bg-brand-light" : ""}>
                <td>
                  <Link
                    href={href(keepView ? view : "week", week[0])}
                    className="flex h-8 w-6 max-sm:h-10 max-sm:w-8 items-center justify-center rounded-md text-xs text-slate-500 hover:bg-slate-100 hover:text-brand"
                    aria-label={`Week of ${week[0]}`}
                    title="Show this week"
                  >
                    ▸
                  </Link>
                </td>
                {week.map((d) => {
                  const inMonth = d.slice(0, 7) === `${year}-${pad(month + 1)}`;
                  const isSelected = view === "day" && d === selected;
                  const isToday = d === today;
                  return (
                    <td key={d} className="p-0.5">
                      <Link
                        href={href(keepView ? view : "day", d)}
                        aria-current={isSelected ? "date" : undefined}
                        className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full tabular-nums ${
                          isSelected
                            ? "bg-brand font-semibold text-white"
                            : isToday
                              ? "font-semibold text-brand ring-2 ring-brand"
                              : inMonth
                                ? "text-slate-800 hover:bg-slate-100"
                                : "text-slate-500 hover:bg-slate-100"
                        }`}
                      >
                        {Number(d.slice(8))}
                      </Link>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="mt-2 flex justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
        <Link
          href={href(keepView ? view : "day", today)}
          className="rounded-md px-2 py-1 font-medium text-brand hover:bg-brand-light max-sm:inline-block max-sm:py-2.5"
        >
          Today
        </Link>
        {!weekOnly && (
          <Link
            href={glance}
            aria-current={glanceOn ? "page" : undefined}
            title={`See all of ${MONTHS[month]} ${year}`}
            className="rounded-md px-2 py-1 font-semibold text-brand hover:bg-brand-light aria-[current=page]:bg-brand aria-[current=page]:text-white max-sm:inline-block max-sm:py-2.5"
          >
            {MONTHS[month]} at a Glance
          </Link>
        )}
      </div>
    </div>
  );
}
