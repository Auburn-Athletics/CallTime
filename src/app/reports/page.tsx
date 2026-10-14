import Link from "next/link";
import { Empty, PageHeader, PERSON_TYPE_LABEL, SegmentTabs, ShowTypeChip } from "@/components/ui";
import { coverage, hoursReport, listEvents, listShowTypes } from "@/lib/data";
import { showColor } from "@/lib/show-colors";
import { addDays, formatShortDay, today } from "@/lib/time";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Reports" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Each report gets its own button, like the Schedule's views (Jake, 2026-10-14). */
const REPORTS = [
  { id: "hours", label: "Hours by Person" },
  { id: "coverage", label: "Event Coverage" },
] as const;
type Report = (typeof REPORTS)[number]["id"];

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; report?: string; show?: string }>;
}) {
  await requirePage("admin");
  const search = await searchParams;
  const from = isDay(search.from) ? search.from! : addDays(today(), -13);
  const to = isDay(search.to) ? search.to! : today();
  const end = addDays(to, 1); // the range includes the end date

  const report: Report = REPORTS.some((r) => r.id === search.report) ? (search.report as Report) : "hours";
  const showId = Number(search.show) || null;
  const link = (over: { report?: Report; show?: number | null }) => {
    const q = new URLSearchParams({ report: over.report ?? report, from, to });
    const show = "show" in over ? over.show : showId;
    if (show) q.set("show", String(show));
    return `/reports?${q}`;
  };

  const [{ totals }, allEvents, showTypes] = await Promise.all([hoursReport(from, end), listEvents(from, end), listShowTypes()]);
  const totalHours = totals.reduce((n, t) => n + t.hours, 0);
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  // The running tally: how many events of each show type in the range, most first (Jake, 2026-10-14).
  const tally = showTypes
    .map((t) => ({ type: t, n: allEvents.filter((e) => e.showTypeId === t.id).length }))
    .filter((t) => t.n > 0)
    .sort((a, b) => b.n - a.n || a.type.name.localeCompare(b.type.name));
  const untyped = allEvents.filter((e) => !e.showTypeId || !typeById.has(e.showTypeId)).length;
  const events = showId ? allEvents.filter((e) => e.showTypeId === showId) : allEvents;

  return (
    <>
      <PageHeader title="Reports" subtitle={`${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${to} 00:00:00`)}`} />

      <SegmentTabs
        label="Reports"
        className="mb-4"
        items={REPORTS.map((r) => ({ href: link({ report: r.id }), label: r.label, on: r.id === report }))}
      />

      <form className="mb-6 flex flex-wrap items-end gap-2">
        <input type="hidden" name="report" value={report} />
        {showId && <input type="hidden" name="show" value={showId} />}
        <label>
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={from} className="input" />
        </label>
        <label>
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={to} className="input" />
        </label>
        <button className="btn-secondary">Update</button>
        {report === "hours" && (
          <a href={`/reports/hours.csv?from=${from}&to=${to}`} className="btn-primary">
            Export hours (CSV)
          </a>
        )}
      </form>

      {report === "hours" && (
        <section className="card">
          <div className="flex items-baseline justify-between border-b border-slate-100 p-4">
            <h2 className="font-semibold">Hours by Person</h2>
            <p className="text-sm text-slate-500">{totalHours.toFixed(1)} confirmed hours</p>
          </div>
          {totals.length ? (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-4 py-2">Name</th>
                  <th className="hidden px-4 py-2 sm:table-cell">Type</th>
                  <th className="px-4 py-2 text-right">Shifts</th>
                  <th className="px-4 py-2 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {totals.map((t) => (
                  <tr key={t.personId}>
                    <td className="px-4 py-2">
                      <Link href={`/staff/${t.personId}`} className="hover:underline">
                        {t.name}
                      </Link>
                    </td>
                    <td className="hidden px-4 py-2 text-slate-500 sm:table-cell">{PERSON_TYPE_LABEL[t.type]}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{t.shifts}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums">{t.hours.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="p-4">
              <Empty>No confirmed shifts in this range.</Empty>
            </div>
          )}
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">
            Hours run from each shift&apos;s start to its end and count only confirmed shifts. The CSV has one row per shift, ready to bring into
            payroll.
          </p>
        </section>
      )}

      {report === "coverage" && (
        <>
          <section className="card mb-4 p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="font-semibold">Events by Show Type</h2>
              <p className="text-sm text-slate-500">
                {allEvents.length} {allEvents.length === 1 ? "event" : "events"} in all
              </p>
            </div>
            {tally.length || untyped ? (
              <div className="flex flex-wrap gap-2">
                {tally.map(({ type, n }) => {
                  const on = showId === type.id;
                  return (
                    <Link
                      key={type.id}
                      href={link({ show: on ? null : type.id })}
                      aria-current={on ? "true" : undefined}
                      title={on ? "Show every show type" : `Show only ${type.name}`}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${
                        on ? "border-brand bg-brand-light font-medium" : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      <span className={`h-2.5 w-2.5 rounded-full ${showColor(type.color).dot}`} aria-hidden />
                      {type.name}
                      <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold tabular-nums">{n}</span>
                    </Link>
                  );
                })}
                {untyped > 0 && (
                  <span className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-500">
                    No show type <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold tabular-nums">{untyped}</span>
                  </span>
                )}
              </div>
            ) : (
              <Empty>No events in this range.</Empty>
            )}
            {showId && (
              <p className="mt-3 text-xs text-slate-500">
                Showing {typeById.get(showId)?.name ?? "one show type"} only.{" "}
                <Link href={link({ show: null })} className="font-medium text-brand hover:underline">
                  Show all
                </Link>
              </p>
            )}
          </section>

          <section className="card">
            <h2 className="border-b border-slate-100 p-4 font-semibold">Event Coverage</h2>
            {events.length ? (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <tr>
                    <th className="px-4 py-2">Event</th>
                    <th className="hidden px-4 py-2 sm:table-cell">Show type</th>
                    <th className="px-4 py-2 text-right">Confirmed</th>
                    <th className="px-4 py-2 text-right">Open</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {events.map((e) => {
                    const c = coverage(e);
                    return (
                      <tr key={e.id}>
                        <td className="px-4 py-2">
                          <Link href={`/events/${e.id}`} className="hover:underline">
                            {e.title}
                          </Link>
                          <span className="block text-xs text-slate-500">{formatShortDay(e.callTime)}</span>
                          {/* On phones the show type sits under the event. */}
                          <span className="mt-1 block sm:hidden">
                            <ShowTypeChip showType={typeById.get(e.showTypeId ?? -1)} />
                          </span>
                        </td>
                        <td className="hidden px-4 py-2 sm:table-cell">
                          <ShowTypeChip showType={typeById.get(e.showTypeId ?? -1)} />
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums">
                          {c.confirmed}/{c.total}
                        </td>
                        <td className={`px-4 py-2 text-right tabular-nums ${c.open ? "font-medium text-amber-700" : ""}`}>{c.open}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="p-4">
                <Empty>No events in this range.</Empty>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
