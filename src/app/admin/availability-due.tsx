"use client";

import Link from "next/link";
import { useActionState } from "react";
import { dateLocale } from "@/lib/time";
import { saveAvailabilityDueDates } from "./actions";

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Admin settings › Scheduling › Availability Due Dates (Jake, 2026-10-15): a
 * due date for each month's availability, since it varies by month. Shows the
 * next 12 months and any earlier month that has a date.
 */
export function AvailabilityDueForm({ dates, months }: { dates: Record<string, string>; months: string[] }) {
  const [state, action, pending] = useActionState(saveAvailabilityDueDates, null);
  return (
    <form action={action} className="space-y-3">
      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {months.map((m) => (
          <label key={m} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="font-medium">{monthName(m)} availability is due</span>
            <input type="date" name={`due-${m}`} defaultValue={dates[m] ?? ""} aria-label={`${monthName(m)} due date`} className="input w-auto" />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save due dates"}
        </button>
        {state?.ok && (
          <span className="text-emerald-700" role="status">
            {state.ok}
          </span>
        )}
        {state?.error && (
          <span className="text-red-700" role="alert">
            {state.error}
          </span>
        )}
        {Object.keys(dates).length > 0 && (
          <Link href="/reports?report=late" className="font-medium text-brand hover:underline">
            See the Late Availability report
          </Link>
        )}
      </div>
    </form>
  );
}
