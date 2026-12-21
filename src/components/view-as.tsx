import { listPeople } from "@/lib/data";

/**
 * View As (Dec 21 list, Jake): an administrator picks an Employee or a Full-Time Staff member and sees that person's
 * Dashboard read-only, with no trip through the Staff list first. It opens the existing See What They See view
 * (/?as=ID), so nothing can be clicked and the visit is logged.
 */
export async function ViewAs({ meId }: { meId: number }) {
  const all = (await listPeople()).filter((p) => p.id !== meId && p.active && p.approved && p.role !== "admin");
  const groups = [
    { label: "Employees", list: all.filter((p) => p.role === "employee") },
    { label: "Full-Time Staff", list: all.filter((p) => p.role === "scheduler") },
  ].filter((g) => g.list.length);
  if (!groups.length) return null;
  return (
    <details className="mb-4 text-sm">
      <summary className="btn-secondary inline-flex cursor-pointer list-none">View As…</summary>
      <form action="/" method="get" className="card mt-2 flex flex-wrap items-end gap-3 p-3">
        <label className="min-w-56 flex-1 font-medium">
          See the Dashboard as
          <select name="as" className="input mt-1 w-full" required defaultValue="">
            <option value="" disabled>
              Pick a person
            </option>
            {groups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.list.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.lastName}, {p.firstName}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button className="btn-primary">View</button>
        <p className="basis-full text-xs text-slate-500">Read-only: nothing can be clicked, and the visit is logged.</p>
      </form>
    </details>
  );
}
