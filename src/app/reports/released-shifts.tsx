import { ListSort } from "@/components/list-sort";
import { typeLabel } from "@/lib/employee-types";
import Link from "next/link";
import { Avatar, Empty } from "@/components/ui";
import { releaseHistory, type ReleaseHistoryRow } from "@/lib/data";
import { formatShortDay, formatTime } from "@/lib/time";

const when = (at: string) => `${formatShortDay(at)}, ${at.slice(0, 4)} at ${formatTime(at)}`;

const OUTCOME: Record<ReleaseHistoryRow["releases"][number]["outcome"], { label: string; tone: string }> = {
  released: { label: "Still released", tone: "bg-violet-50 text-violet-800 ring-violet-200" },
  picked_up: { label: "Picked up", tone: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  taken_back: { label: "Taken back", tone: "bg-slate-100 text-slate-700 ring-slate-200" },
  lapsed: { label: "Not picked up", tone: "bg-amber-50 text-amber-800 ring-amber-200" },
};

/**
 * Released Shifts (Jake, 2026-10-15): how many times each employee released
 * a shift, with the reason they gave and how each one ended. From and To are
 * optional; blank means all time.
 */
export async function ReleasedShifts({ from, to }: { from?: string; to?: string }) {
  const rows = await releaseHistory(from, to);
  const total = rows.reduce((n, r) => n + r.releases.length, 0);
  return (
    <>
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <input type="hidden" name="report" value="releases" />
        <label>
          <span className="label">From</span>
          <input type="date" name="from" defaultValue={from ?? ""} className="input" />
        </label>
        <label>
          <span className="label">To</span>
          <input type="date" name="to" defaultValue={to ?? ""} className="input" />
        </label>
        <button className="btn-secondary">Update</button>
        {(from || to) && (
          <Link href="/reports?report=releases" className="pb-2.5 text-sm font-medium text-brand hover:underline">
            All time
          </Link>
        )}
      </form>
      <section className="card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 p-4">
          <h2 className="font-semibold">Released Shifts</h2>
          {rows.length > 1 && (
            <ListSort
              target="released-list"
              keys={[
                { id: "name", label: "Name", attr: "sortName" },
                { id: "count", label: "Releases", attr: "sortCount", numeric: true, desc: true },
              ]}
            />
          )}
          <p className="w-full text-sm text-slate-500">
            {total} {total === 1 ? "release" : "releases"} by {rows.length} {rows.length === 1 ? "employee" : "employees"}
          </p>
        </div>
        {rows.length ? (
          <ul id="released-list" className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.personId} data-sort-name={`${r.lastName} ${r.firstName}`.toLowerCase()} data-sort-count={r.releases.length}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <Avatar person={{ id: r.personId, firstName: r.firstName, lastName: r.lastName, photoVersion: r.photoVersion }} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {r.lastName}, {r.firstName}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {typeLabel(r.type, r.employeeTypeId)} · {r.pickedUp} picked up · {r.takenBack} taken back
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-lg leading-tight font-semibold text-violet-800">{r.releases.length}</span>
                      <span className="block text-xs text-slate-500">{r.releases.length === 1 ? "release" : "releases"}</span>
                    </span>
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
                    {r.releases.map((x) => (
                      <li key={x.id} className="rounded-lg bg-white p-3 ring-1 ring-slate-200">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="font-medium">
                            {x.eventId ? (
                              <Link href={`/events/${x.eventId}`} className="hover:underline">
                                {x.label}
                              </Link>
                            ) : (
                              x.label
                            )}
                          </p>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${OUTCOME[x.outcome].tone}`}>
                            {x.outcome === "picked_up" && x.pickedUpBy ? `Picked up by ${x.pickedUpBy}` : OUTCOME[x.outcome].label}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-700">
                          <span className="text-slate-500">Reason: </span>
                          {x.note ?? <span className="text-slate-500">None given</span>}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Released {when(x.releasedAt)}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>No one has released a shift{from || to ? " in these dates" : " yet"}.</Empty>
        )}
      </section>
    </>
  );
}
