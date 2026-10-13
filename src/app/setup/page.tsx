import { createPosition, createShowType, createTemplate, deleteShowType, deleteTemplate } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { listPositions, listShowTypes, listTemplates } from "@/lib/data";
import { SHOW_TYPE_COLORS, showColor } from "@/lib/show-colors";

export const metadata = { title: "Setup" };

export default async function SetupPage() {
  const [showTypes, positions, templates] = await Promise.all([listShowTypes(), listPositions(), listTemplates()]);

  return (
    <>
      <PageHeader title="Setup" subtitle="Show types, positions, and crew templates for your department." />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="border-b border-slate-100 p-4 font-semibold">Show types</h2>
          <ul className="divide-y divide-slate-100">
            {showTypes.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${showColor(t.color).dot}`} />
                  {t.name}
                </span>
                <form action={deleteShowType}>
                  <input type="hidden" name="id" value={t.id} />
                  <ConfirmButton
                    message={`Delete the show type "${t.name}"? Its events stay on the schedule without a show type.`}
                    className="text-xs text-slate-400 hover:text-red-600"
                  >
                    Delete
                  </ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={createShowType} className="flex flex-wrap gap-2 border-t border-slate-100 p-4">
            <input name="name" required placeholder="New show type" className="input w-auto flex-1" aria-label="Show type name" />
            <select name="color" className="input w-auto" aria-label="Color" defaultValue="teal">
              {SHOW_TYPE_COLORS.map((c) => (
                <option key={c} value={c}>
                  {c[0].toUpperCase() + c.slice(1)}
                </option>
              ))}
            </select>
            <button className="btn-secondary">Add</button>
          </form>
        </section>

        <section className="card">
          <h2 className="border-b border-slate-100 p-4 font-semibold">Positions</h2>
          <p className="flex flex-wrap gap-2 p-4">
            {positions.map((p) => (
              <span key={p.id} className="rounded-full bg-slate-100 px-3 py-1 text-sm">
                {p.name}
              </span>
            ))}
          </p>
          <form action={createPosition} className="flex gap-2 border-t border-slate-100 p-4">
            <input name="name" required placeholder="New position" className="input flex-1" aria-label="Position name" />
            <button className="btn-secondary">Add</button>
          </form>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="border-b border-slate-100 p-4 font-semibold">Crew templates</h2>
          <ul className="divide-y divide-slate-100">
            {templates.map((t) => (
              <li key={t.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{t.name}</p>
                  <p className="text-slate-500">{t.positions.map((p) => (p.count > 1 ? `${p.count} ${p.positionName}` : p.positionName)).join(", ")}</p>
                </div>
                <form action={deleteTemplate}>
                  <input type="hidden" name="id" value={t.id} />
                  <ConfirmButton message={`Delete the template "${t.name}"?`} className="text-xs text-slate-400 hover:text-red-600">
                    Delete
                  </ConfirmButton>
                </form>
              </li>
            ))}
          </ul>
          <form action={createTemplate} className="border-t border-slate-100 p-4">
            <p className="mb-3 text-sm font-medium">New template</p>
            <input name="name" required placeholder="e.g. Volleyball: SEC Network+ (3 cameras)" className="input mb-3" aria-label="Template name" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {positions.map((p) => (
                <label key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                  {p.name}
                  <input type="number" name={`count-${p.id}`} min={0} max={20} defaultValue={0} className="w-14 rounded border border-slate-300 px-1 py-0.5 text-right" />
                </label>
              ))}
            </div>
            <button className="btn-secondary mt-3">Save template</button>
          </form>
        </section>
      </div>
    </>
  );
}
