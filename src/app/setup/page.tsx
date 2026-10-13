import { createPosition, createShowType, deleteShowType, setShowTypePositions } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { listPositions, listShowTypesWithPositions } from "@/lib/data";
import { SHOW_TYPE_COLORS, showColor } from "@/lib/show-colors";

export const metadata = { title: "Setup" };

export default async function SetupPage() {
  const [showTypes, positions] = await Promise.all([listShowTypesWithPositions(), listPositions()]);

  return (
    <>
      <PageHeader title="Setup" subtitle="Show types, the positions each one needs, and your position list." />

      <section className="mb-6">
        <h2 className="mb-1 font-semibold">Show types</h2>
        <p className="mb-3 text-sm text-slate-500">
          Set how many of each position a show type usually needs. New games of that show type start with this list.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          {showTypes.map((t) => (
            <div key={t.id} className="card">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                <span className="flex items-center gap-2 font-medium">
                  <span className={`h-2.5 w-2.5 rounded-full ${showColor(t.color).dot}`} />
                  {t.name}
                </span>
                <form action={deleteShowType}>
                  <input type="hidden" name="id" value={t.id} />
                  <ConfirmButton
                    message={`Delete the show type "${t.name}"? Its games stay on the schedule without a show type.`}
                    className="text-xs text-slate-400 hover:text-red-600"
                  >
                    Delete
                  </ConfirmButton>
                </form>
              </div>
              <form action={setShowTypePositions} className="p-4">
                <input type="hidden" name="showTypeId" value={t.id} />
                <div className="grid grid-cols-2 gap-2">
                  {positions.map((p) => (
                    <label
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                    >
                      {p.name}
                      <input
                        type="number"
                        name={`count-${p.id}`}
                        min={0}
                        max={30}
                        defaultValue={t.positions.find((x) => x.positionId === p.id)?.count ?? 0}
                        className="w-14 rounded border border-slate-300 px-1 py-0.5 text-right"
                        aria-label={`${t.name}: number of ${p.name}`}
                      />
                    </label>
                  ))}
                </div>
                <button className="btn-secondary mt-3">Save positions</button>
              </form>
            </div>
          ))}
        </div>
        <form action={createShowType} className="card mt-4 flex flex-wrap gap-2 p-4">
          <input name="name" required placeholder="New show type" className="input w-auto flex-1" aria-label="Show type name" />
          <select name="color" className="input w-auto" aria-label="Color" defaultValue="teal">
            {SHOW_TYPE_COLORS.map((c) => (
              <option key={c} value={c}>
                {c[0].toUpperCase() + c.slice(1)}
              </option>
            ))}
          </select>
          <button className="btn-secondary">Add show type</button>
        </form>
      </section>

      <section className="card max-w-2xl">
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
    </>
  );
}
