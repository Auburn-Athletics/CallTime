import Link from "next/link";
import { Empty, PageHeader, PERSON_TYPE_LABEL } from "@/components/ui";
import { coverage, hoursReport, listEvents } from "@/lib/data";
import { addDays, formatShortDay, today } from "@/lib/time";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Reports" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requirePage("admin");
  const search = await searchParams;
  const from = isDay(search.from) ? search.from! : addDays(today(), -13);
  const to = isDay(search.to) ? search.to! : today();
  const end = addDays(to, 1); // the range includes the end date

  const [{ totals }, events] = await Promise.all([hoursReport(from, end), listEvents(from, end)]);
  const totalHours = totals.reduce((n, t) => n + t.hours, 0);

  return (
    <>
      <PageHeader title="Reports" subtitle={`${formatShortDay(`${from} 00:00:00`)} – ${formatShortDay(`${to} 00:00:00`)}`} />

      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label>
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={from} className="input" />
        </label>
        <label>
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={to} className="input" />
        </label>
        <button className="btn-secondary">Update</button>
        <a href={`/reports/hours.csv?from=${from}&to=${to}`} className="btn-primary">
          Export hours (CSV)
        </a>
      </form>

      <section className="card mb-8">
        <div className="flex items-baseline justify-between border-b border-slate-100 p-4">
          <h2 className="font-semibold">Hours by person</h2>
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
          Hours run from each shift&apos;s start to its end and count only confirmed shifts. The CSV has one row per shift, ready
          to bring into payroll.
        </p>
      </section>

      <section className="card">
        <h2 className="border-b border-slate-100 p-4 font-semibold">Event coverage</h2>
        {events.length ? (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr>
                <th className="px-4 py-2">Event</th>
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
  );
}
