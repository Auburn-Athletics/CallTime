import { asc, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { employeeTypes, people } from "@/db/schema";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/lib/permissions";
import { StaffTabs } from "../tabs";
import { AddEmployeeType, EmployeeTypeRow } from "./forms";

export const metadata = { title: "Employee Types" };

/**
 * Staff › Employee Types (Jake, 2026-10-21): the department's own names for its kinds of employee.
 * Each works like one of the built-in kinds, which decides pay, hour limits and the student fields.
 */
export default async function EmployeeTypesPage() {
  await requirePage("admin");
  const db = await getDb();
  const [types, staff] = await Promise.all([
    db.select().from(employeeTypes).orderBy(asc(employeeTypes.sortOrder), asc(employeeTypes.id)),
    db.select({ type: people.type, employeeTypeId: people.employeeTypeId }).from(people).where(isNull(people.removedAt)),
  ]);
  // People with no type picked count toward the first type that works like theirs.
  const countOf = (t: (typeof types)[number]) =>
    staff.filter(
      (p) =>
        p.employeeTypeId === t.id || (p.employeeTypeId == null && p.type === t.worksLike && types.find((x) => x.worksLike === p.type)?.id === t.id),
    ).length;
  return (
    <>
      <PageHeader sticky title="Staff" />
      <StaffTabs />
      <section className="card mb-6 max-w-4xl p-5">
        <h2 className="text-lg font-semibold">Employee Types</h2>
        <p className="mb-4 text-sm text-slate-500">
          The kinds of employee your department has. Rename them to match your school&apos;s words, or add your own. &ldquo;Works Like&rdquo; decides
          how each is paid and whether a Banner ID and graduation are asked for. Paid, Weekly Hour Limit and Kronos ID follow it unless you pick
          something else for that type.
        </p>
        <ul className="divide-y divide-slate-100">
          {types.map((t) => (
            <EmployeeTypeRow
              key={t.id}
              id={t.id}
              name={t.name}
              worksLike={t.worksLike}
              count={countOf(t)}
              own={{ paid: t.paid, hourLimit: t.hourLimit, kronosId: t.kronosId }}
            />
          ))}
        </ul>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <AddEmployeeType />
        </div>
      </section>
    </>
  );
}
