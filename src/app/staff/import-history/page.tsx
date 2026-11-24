import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { historyImports, listPeople } from "@/lib/data";
import { HISTORY_FIELDS } from "@/lib/history-import";
import { requirePage } from "@/lib/permissions";
import { formatDay, formatNumericDate } from "@/lib/time";
import { ImportHistoryForm } from "./import-history";
import { undoHistoryImport } from "./actions";

export const metadata = { title: "Import Work History" };

/**
 * Staff › Import Work History (Jake, 2026-11-23): bring each person's past shifts in from Humanity, so their
 * Work History, Hours worked and Achievements count the time they worked before CallTime. One file with
 * everyone's shifts, or one employee's file.
 */
export default async function ImportHistoryPage({ searchParams }: { searchParams: Promise<{ person?: string }> }) {
  await requirePage("admin");
  const { person } = await searchParams;
  const [staff, imports] = await Promise.all([listPeople({ includeInactive: true }), historyImports()]);
  const people = staff.map((p) => ({ id: p.id, name: `${p.lastName}, ${p.firstName}${p.active ? "" : " (disabled)"}` }));
  const preset = people.some((p) => p.id === Number(person)) ? Number(person) : null;
  return (
    <div className="max-w-3xl">
      <Link href={preset ? `/staff/${preset}` : "/staff"} className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ {preset ? "Profile" : "Staff"}
      </Link>
      <PageHeader title="Import Work History" subtitle="Bring in shifts people worked before CallTime, from Humanity's Excel or CSV export." />
      <div className="card mb-4 space-y-2 p-4 text-sm text-slate-600">
        <p>
          In Humanity, export a <strong>Shifts</strong> or <strong>Timesheets</strong> report as Excel or CSV, for one employee or everyone. Each row
          needs a <strong>Date</strong> (or a start date and time) and either <strong>Start</strong> and <strong>End</strong> times or{" "}
          <strong>Hours</strong>. For everyone&apos;s shifts, the file also needs the <strong>Employee</strong> name, email or employee ID. Position,
          Show Type, Shift Title, Location and Notes are kept when the file has them.
        </p>
        <p>
          Imported shifts show under Shifts Before CallTime on each person&apos;s profile and count toward Hours Worked, Shifts Worked, Achievements
          and their Work History PDF. They never show on the Schedule, Payroll, Kronos or the Time Clock, and no one is notified. Shifts already
          imported, or already on the CallTime schedule, are left out, so you can import an updated file again. Anyone in the file who isn&apos;t on
          staff in CallTime is left out.
        </p>
        <p className="text-xs text-slate-500">
          Columns CallTime looks for: {HISTORY_FIELDS.map((f) => f.label).join(", ")}. You can change which is which after you check the file.
        </p>
      </div>
      <ImportHistoryForm people={people} preset={preset} />

      {imports.length > 0 && (
        <section className="card mt-6">
          <h2 className="border-b border-slate-100 p-4 font-semibold">Past Imports</h2>
          <ul className="divide-y divide-slate-100">
            {imports.map((b) => (
              <li key={b.batch} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <div>
                  <p className="font-medium">
                    {b.shifts.toLocaleString("en-US")} {b.shifts === 1 ? "shift" : "shifts"} for {b.people} {b.people === 1 ? "person" : "people"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatNumericDate(`${b.from} 00:00:00`)} to {formatNumericDate(`${b.to} 00:00:00`)} · imported {formatDay(b.importedAt)}
                    {b.by ? ` by ${b.by}` : ""}
                  </p>
                </div>
                <form action={undoHistoryImport}>
                  <input type="hidden" name="batch" value={b.batch} />
                  <ConfirmButton
                    message={`Undo this import? Its ${b.shifts} ${b.shifts === 1 ? "shift comes" : "shifts come"} off everyone's Work History. Achievements already given stay.`}
                    className="font-medium text-red-700 hover:underline"
                  >
                    Undo Import
                  </ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
