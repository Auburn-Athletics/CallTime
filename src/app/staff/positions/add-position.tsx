"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { addPosition } from "@/app/actions";

/** The Add position button and its pop-up: one or more positions (name, hourly and flat rates) and the show types that use them. */
export function AddPosition({ showTypes }: { showTypes: { id: number; name: string }[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary"
        onClick={() => {
          setRound((r) => r + 1);
          setTimeout(() => dialog.current?.showModal());
        }}
      >
        Add position
      </button>
      <dialog
        ref={dialog}
        aria-label="Add position"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <AddPositionForm key={round} showTypes={showTypes} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function AddPositionForm({ showTypes, close }: { showTypes: { id: number; name: string }[]; close: () => void }) {
  const [state, action, pending] = useActionState(addPosition, null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [rows, setRows] = useState([0]);
  const addRow = () => setRows((r) => [...r, Math.max(...r) + 1]);
  useEffect(() => {
    if (state?.ok) setTimeout(close, 1200);
  }, [state, close]);
  const toggle = (id: number) =>
    setChecked((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <form
      // Submitted by hand so a "name taken" error doesn't wipe the rows already typed.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="flex max-h-[90vh] flex-col"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold">Add position</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          ✕
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto p-5">
        <fieldset>
          <legend className="sr-only">Positions</legend>
          <div className="space-y-2">
            {rows.map((key, i) => (
              <div key={key} className="flex items-end gap-2">
                <label className="block min-w-0 flex-1 text-sm">
                  <span className={i ? "sr-only" : "label"}>Position name</span>
                  <input
                    name="name"
                    required
                    maxLength={60}
                    className="input"
                    placeholder={i ? "Another position" : "e.g. Drone operator"}
                    autoFocus={i === rows.length - 1}
                    aria-label={`Position ${i + 1} name`}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addRow();
                      }
                    }}
                  />
                </label>
                <label className="block w-22 text-sm">
                  <span className={i ? "sr-only" : "label"}>Per hour</span>
                  <input name="rate" inputMode="decimal" className="input" placeholder="$0.00" aria-label={`Position ${i + 1} hourly rate`} />
                </label>
                <label className="block w-22 text-sm">
                  <span className={i ? "sr-only" : "label"}>Flat</span>
                  <input name="flat" inputMode="decimal" className="input" placeholder="$0.00" aria-label={`Position ${i + 1} flat rate`} />
                </label>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((k) => k !== key))}
                    className="mb-1 rounded-md px-2 py-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Remove position ${i + 1}`}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>
          <button type="button" onClick={addRow} className="mt-2 text-sm font-medium text-brand hover:underline">
            + Add another position
          </button>
        </fieldset>

        {showTypes.length > 0 && (
          <fieldset>
            <legend className="label">Show types that use {rows.length > 1 ? "them" : "it"}</legend>
            <p className="mb-2 text-xs text-slate-500">Optional. Check each show type and how many a game needs.</p>
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {showTypes.map((t) => (
                <li key={t.id} className={`flex items-center gap-3 px-3 py-2 ${checked.has(t.id) ? "bg-brand-light/40" : ""}`}>
                  <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      name="showTypeIds"
                      value={t.id}
                      checked={checked.has(t.id)}
                      onChange={() => toggle(t.id)}
                      className="h-4 w-4 accent-brand"
                    />
                    <span className="truncate">{t.name}</span>
                  </label>
                  {checked.has(t.id) && (
                    <input
                      type="number"
                      name={`count-${t.id}`}
                      min={1}
                      max={30}
                      defaultValue={1}
                      className="w-14 rounded border border-slate-300 px-1 py-0.5 text-right text-sm"
                      aria-label={`Number per ${t.name} game`}
                    />
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        {state?.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {state.error}
          </p>
        )}
        {state?.ok && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
            {state.ok}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || !!state?.ok}>
          {pending ? "Adding…" : rows.length > 1 ? `Add ${rows.length} positions` : "Add position"}
        </button>
      </div>
    </form>
  );
}
