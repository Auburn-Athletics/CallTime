"use client";

import { useActionState } from "react";
import { ShowTypeChip } from "@/components/ui";
import { addRateType, deleteRateType, saveRateType, saveShowTypeRates } from "./actions";

function Message({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="text-sm text-red-700" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="text-sm text-emerald-700" role="status">
        {state.ok}
      </p>
    );
  return null;
}

function PaidSelect({ perHour, label }: { perHour: boolean; label: string }) {
  return (
    <select key={perHour ? "1" : "0"} name="perHour" defaultValue={perHour ? "1" : "0"} className="input w-auto" aria-label={label}>
      <option value="1">Per Hour</option>
      <option value="0">Per Game</option>
    </select>
  );
}

/** One rate type: rename it and pick how it's paid. The department's own can be deleted. */
export function RateTypeRow({
  rateKey,
  name,
  builtIn,
  perHour,
  uses,
}: {
  rateKey: string;
  name: string;
  builtIn: string | null;
  perHour: boolean;
  uses: number;
}) {
  const [state, action, saving] = useActionState(saveRateType, null);
  const [deleted, remove, deleting] = useActionState(deleteRateType, null);
  return (
    <li className="py-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="key" value={rateKey} />
        <label className="block min-w-0 flex-1 text-sm sm:max-w-xs">
          <span className="label">Name</span>
          <input name="name" defaultValue={name} maxLength={40} required className="input w-full" />
        </label>
        <label className="block text-sm">
          <span className="label">Paid</span>
          <PaidSelect perHour={perHour} label={`How ${name} is paid`} />
        </label>
        <button className="btn-secondary" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </button>
        {!builtIn && (
          <button formAction={remove} className="btn-secondary text-red-700" disabled={deleting}>
            {deleting ? "Deleting…" : "Delete"}
          </button>
        )}
      </form>
      <p className="mt-1 text-xs text-slate-500">
        {builtIn && builtIn !== name ? `Built in as ${builtIn}. ` : builtIn ? "Built in. " : "Added by your department. "}
        {uses === 1 ? "1 show type pays it." : `${uses} show types pay it.`}
      </p>
      <Message state={deleted ?? state} />
    </li>
  );
}

/** Add Rate Type: a name and how it's paid. */
export function AddRateType() {
  const [state, action, saving] = useActionState(addRateType, null);
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">Add Rate Type</h3>
      <form key={state?.ok ?? "add"} action={action} className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm sm:max-w-xs">
          <span className="label">Name</span>
          <input name="name" maxLength={40} required className="input w-full" placeholder="Bowl Game" />
        </label>
        <label className="block text-sm">
          <span className="label">Paid</span>
          <PaidSelect perHour={false} label="How the new rate type is paid" />
        </label>
        <button className="btn-primary" disabled={saving}>
          {saving ? "Adding…" : "Add Rate Type"}
        </button>
      </form>
      <Message state={state} />
    </div>
  );
}

/** Every show type with the rate type it pays. */
export function ShowTypeRates({
  types,
  shows,
}: {
  types: { key: string; name: string }[];
  shows: { id: number; name: string; color: string; rateKey: string | null; byName: string }[];
}) {
  const [state, action, saving] = useActionState(saveShowTypeRates, null);
  if (!shows.length) return <p className="text-sm text-slate-500">No show types yet. Add them on Staff › Show Types.</p>;
  return (
    <form action={action} className="space-y-4">
      <ul className="divide-y divide-slate-100">
        {shows.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <ShowTypeChip showType={s} />
            <select
              key={s.rateKey ?? "auto"}
              name={`rate-${s.id}`}
              defaultValue={s.rateKey ?? "auto"}
              className="input w-auto"
              aria-label={`Rate ${s.name} pays`}
            >
              <option value="auto">By Name ({s.byName})</option>
              {types.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save Show Types"}
        </button>
        <Message state={state} />
      </div>
    </form>
  );
}
