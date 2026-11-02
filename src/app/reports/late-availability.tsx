import { ListSort } from "@/components/list-sort";
import { typeLabel } from "@/lib/employee-types";
import Link from "next/link";
import { Avatar, Empty } from "@/components/ui";
import { repeatLabel } from "@/lib/availability";
import { lateAvailability } from "@/lib/data";
import { dateLocale, formatDay, formatShortDay, formatTime } from "@/lib/time";

const daysLate = (due: string, at: string) => Math.round((Date.parse(`${at.slice(0, 10)}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
const when = (at: string) => `${formatShortDay(at)}, ${at.slice(0, 4)} at ${formatTime(at)}`;
const hhmm = (t: string, day: string) => formatTime(`${day} ${t}:00`);

const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(dateLocale(), { month: "long", year: "numeric", timeZone: "UTC" });

/** The month the report opens on: the latest one whose due date has passed, else the next one coming up. */
export function defaultDueMonth(dates: Record<string, string>, day: string) {
  const months = Object.keys(dates).sort();
  return months.filter((m) => dates[m] < day).at(-1) ?? months[0] ?? null;
}

/**
 * Late Availability (Jake, 2026-10-15): for a month, everyone who put in
 * availability for that month after its due date (set per month in Admin
 * settings › Scheduling), with what they added or changed and when.
 */
export async function LateAvailability({ dates, month }: { dates: Record<string, string>; month: string | null }) {
  const months = Object.keys(dates).sort();
  const due = month ? dates[month] : undefined;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end gap-2">
        {months.length > 0 && (
          <form className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="report" value="late" />
            <label>
              <span className="label">Month</span>
              <select name="month" defaultValue={month ?? ""} className="input w-auto">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)} (due {formatShortDay(`${dates[m]} 00:00:00`)})
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-secondary">Show</button>
          </form>
        )}
        <Link href="/admin?section=scheduling&group=availability#availability-due" className="pb-2.5 text-sm font-medium text-brand hover:underline">
          {months.length ? "Change the due dates in Admin settings" : "Set the due dates in Admin settings"}
        </Link>
      </div>
      {month && due ? (
        <Report due={due} month={month} />
      ) : (
        <Empty action={{ href: "/admin?section=scheduling&group=availability#availability-due", label: "Set due dates" }}>
          No availability due dates are set yet. Set one for each month in Admin settings › Scheduling.
        </Empty>
      )}
    </>
  );
}

async function Report({ due, month }: { due: string; month: string }) {
  const rows = await lateAvailability(due, month);
  return (
    <section className="card">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
        <h2 className="font-semibold">Late Availability</h2>
        {rows.length > 1 && (
          <ListSort
            target="late-availability-list"
            keys={[
              { id: "name", label: "Name", attr: "sortName" },
              { id: "late", label: "Days late", attr: "sortCount", numeric: true, desc: true },
            ]}
          />
        )}
        <p className="w-full text-sm text-slate-500">
          {rows.length} {rows.length === 1 ? "employee" : "employees"} put in {monthName(month)} availability after it was due{" "}
          {formatDay(`${due} 00:00:00`)}
        </p>
      </div>
      {rows.length ? (
        <ul id="late-availability-list" className="divide-y divide-slate-100">
          {rows.map((r) => {
            const late = daysLate(due, r.first);
            return (
              <li key={r.personId} data-sort-name={`${r.lastName} ${r.firstName}`.toLowerCase()} data-sort-count={late}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <Avatar person={{ id: r.personId, firstName: r.firstName, lastName: r.lastName, photoVersion: r.photoVersion }} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {r.lastName}, {r.firstName}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {typeLabel(r.type, r.employeeTypeId)} · First late entry {when(r.first)}
                      </span>
                    </span>
                    <span className="hidden text-right text-sm sm:block">
                      <span className="block font-semibold text-red-700">
                        {late} {late === 1 ? "day" : "days"} late
                      </span>
                      <span className="block text-xs text-slate-500">
                        {r.entries.length} {r.entries.length === 1 ? "entry" : "entries"}
                      </span>
                    </span>
                    <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 sm:hidden">{late}d late</span>
                    <svg
                      viewBox="0 0 20 20"
                      className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M5 8l5 5 5-5z" />
                    </svg>
                  </summary>
                  <ul className="space-y-2 bg-slate-50 px-4 py-3 text-sm sm:pl-16">
                    {r.entries.map((e) => (
                      <li key={e.id} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                        <p className="font-medium">
                          {formatDay(`${e.startDay} 00:00:00`)} ·{" "}
                          {e.startTime && e.endTime ? `${hhmm(e.startTime, e.startDay)} – ${hhmm(e.endTime, e.startDay)}` : "All day"}
                        </p>
                        <p className="text-slate-600">{repeatLabel(e)}</p>
                        {e.notes && <p className="text-slate-600">&ldquo;{e.notes}&rdquo;</p>}
                        <p className="mt-1 text-xs text-red-700">
                          {e.kind === "added" ? "Added" : "Changed"} {when(e.at)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-6 text-center text-sm text-slate-500">Everyone put in their availability on time.</p>
      )}
    </section>
  );
}
