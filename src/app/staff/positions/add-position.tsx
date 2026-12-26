"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { addPosition } from "@/app/actions";
import { ShowTypePicks } from "./show-type-picks";
import { XIcon } from "@/components/ui";

/**
 * The Add position button and its pop-up: one or more position names and the show types that use them.
 * Pay rates are set afterwards in Payroll › Time Card or the position's Edit (Jake, 2026-10-19).
 */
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
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Add position"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        <AddPositionForm key={round} showTypes={showTypes} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function AddPositionForm({ showTypes, close }: { showTypes: { id: number; name: string }[]; close: () => void }) {
  const [state, action, pending] = useActionState(addPosition, null);
  const [rows, setRows] = useState([0]);
  const addRow = () => setRows((r) => [...r, Math.max(...r) + 1]);
  useEffect(() => {
    if (state?.ok) setTimeout(close, 1200);
  }, [state, close]);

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
      <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
        <h2 className="text-lg font-semibold">Add position</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        <fieldset>
          <legend className="sr-only">Positions</legend>
          <div className="space-y-2">
            {rows.map((key, i) => (
              <div key={key} className="space-y-2 rounded-xl border border-slate-200 p-3">
                <div className="flex items-end gap-2">
                  <label className="block min-w-0 flex-1 text-sm">
                    <span className="label">{rows.length > 1 ? `Position ${i + 1}` : "Position name"}</span>
                    <input
                      name="name"
                      required
                      maxLength={60}
                      className="input"
                      placeholder={i ? "Another position" : "e.g. Drone operator"}
                      // eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it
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
                  {rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRows(rows.filter((k) => k !== key))}
                      className="mb-1 rounded-md px-2 py-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
                      aria-label={`Remove position ${i + 1}`}
                    >
                      <XIcon />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={addRow} className="mt-2 text-sm font-medium text-brand hover:underline">
            + Add another position
          </button>
        </fieldset>

        <ShowTypePicks showTypes={showTypes} legend={`Show Types that use ${rows.length > 1 ? "them" : "it"}`} />
        <p className="text-xs text-slate-500">Set pay rates afterwards in Payroll › Time Card.</p>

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

      <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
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
