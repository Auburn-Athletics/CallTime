import { Empty } from "@/components/ui";
import { listPeople, listShowTypes, punchesBetween } from "@/lib/data";
import { addDays, today } from "@/lib/time";
import { TimeSheet } from "./time-sheet";
import { canSchedule, isAdmin, requirePage } from "@/lib/permissions";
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
  const viewer = await requirePage("admin");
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
  // Schedulers see (and approve) only clock-outs for their show types and positions.
  const punches = all.filter((p) => (!showId || p.showTypeId === showId) && canSchedule(viewer, p.showTypeId, p.positionId));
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
        <label className="text-sm">
          <span className="label">Approval</span>
          <select name="status" defaultValue={status} className="input">
            {Object.entries(STATUSES).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        </label>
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
        {isAdmin(viewer) && (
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
