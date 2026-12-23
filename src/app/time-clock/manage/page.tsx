import { Empty } from "@/components/ui";
import { listPeople, listShowTypes, punchesBetween } from "@/lib/data";
import { addDays, today } from "@/lib/time";
import { TimeSheet } from "./time-sheet";
import { can, requirePagePower } from "@/lib/permissions";
import { PersonSelect } from "@/components/person-select";

export const metadata = { title: "Manage Time Sheets" };

const isDay = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const STATUSES = { unapproved: "Unapproved", approved: "Approved", all: "All" } as const;
type Search = { from?: string; to?: string; person?: string; show?: string; status?: string };

/**
 * Finished shifts (clocked in and out) to review and approve for payroll,
 * filtered by dates, approval, employee, and show type.
 */
export default async function ManageTimeSheetsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const viewer = await requirePagePower("timeClock");
  const search = await searchParams;
  let from = isDay(search.from) ? search.from! : addDays(today(), -6);
  let to = isDay(search.to) ? search.to! : today();
  if (to < from) [from, to] = [to, from];
  const status = (search.status && search.status in STATUSES ? search.status : "unapproved") as keyof typeof STATUSES;
  const personId = Number(search.person) || undefined;
  const showId = Number(search.show) || undefined;

  const [all, people, showTypes] = await Promise.all([
    punchesBetween(from, addDays(to, 1), {
      personId,
      finishedOnly: true,
      approved: status === "all" ? undefined : status === "approved",
    }),
    listPeople({ includeInactive: true }),
    listShowTypes(),
  ]);
  // Administrators, and added roles with Time Clock (Jake, 2026-10-21), see every clock-out.
  const punches = all.filter((p) => !showId || p.showTypeId === showId);
  const csv = new URLSearchParams({ from, to, ...(personId ? { person: String(personId) } : {}), ...(showId ? { show: String(showId) } : {}) });

  return (
    <>
      <form action="/time-clock/manage" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="label">Start date</span>
          <input type="date" name="from" defaultValue={from} className="input" required />
        </label>
        <label className="text-sm">
          <span className="label">End date</span>
          <input type="date" name="to" defaultValue={to} className="input" required />
        </label>
        <fieldset className="text-sm">
          <legend className="label">Approval</legend>
          {/* Chips instead of a drop-down: one tap, and the choices are all in sight. */}
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(STATUSES).map(([v, label]) => (
              <label
                key={v}
                className="cursor-pointer rounded-full border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand"
              >
                <input type="radio" name="status" value={v} defaultChecked={v === status} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="text-sm">
          <span className="label">Employee</span>
          <PersonSelect
            name="person"
            defaultValue={personId ? String(personId) : ""}
            options={[{ value: "", label: "All employees" }, ...people.map((p) => ({ value: String(p.id), label: `${p.lastName}, ${p.firstName}` }))]}
          />
        </label>
        <label className="text-sm">
          <span className="label">Show type</span>
          <select name="show" defaultValue={showId ?? ""} className="input">
            <option value="">All Show Types</option>
            {showTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <button className="btn-secondary">Show</button>
        {can(viewer, "timeClock") && (
          <a href={`/time-clock/manage/approved.csv?${csv}`} className="ml-auto text-sm font-medium text-brand hover:underline">
            Download approved hours (CSV)
          </a>
        )}
      </form>

      <section className="card">
        {punches.length ? (
          <TimeSheet punches={punches} />
        ) : (
          <Empty>{status === "unapproved" ? "Nothing waiting for approval in these dates." : "No finished clock-ins in these dates."}</Empty>
        )}
      </section>
    </>
  );
}
