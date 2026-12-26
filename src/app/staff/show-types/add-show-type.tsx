"use client";

import { defaultCount } from "@/lib/positions";
import { useActionState, useEffect, useRef, useState } from "react";
import { addShowType } from "@/app/actions";
import { ShowColorPicker } from "./color-picker";
import { XIcon } from "@/components/ui";

/** The Add show type button and its pop-up: a name, a color, and the positions it needs. */
export function AddShowType({ positions }: { positions: { id: number; name: string; defaultCount: number | null }[] }) {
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
        Add show type
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Add show type"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        <AddShowTypeForm key={round} positions={positions} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function AddShowTypeForm({ positions, close }: { positions: { id: number; name: string; defaultCount: number | null }[]; close: () => void }) {
  const [state, action, pending] = useActionState(addShowType, null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [extra, setExtra] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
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
  const addExtra = () => {
    const name = draft.trim();
    if (!name) return;
    const known = positions.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (known) setChecked((c) => new Set(c).add(known.id));
    else if (!extra.some((e) => e.toLowerCase() === name.toLowerCase())) setExtra([...extra, name]);
    setDraft("");
  };
  const total = checked.size + extra.length;
  const allPicked = positions.length > 0 && positions.every((p) => checked.has(p.id));

  return (
    <form action={action} className="flex max-h-[90vh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
        <h2 className="text-lg font-semibold">Add show type</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        <div className="flex gap-2">
          <label className="block min-w-0 flex-1 text-sm">
            <span className="label">Show type name</span>
            {/* eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it */}
            <input name="name" required maxLength={60} className="input" placeholder="e.g. Baseball stream" autoFocus />
          </label>
        </div>
        <div className="text-sm">
          <span className="label">Color</span>
          <ShowColorPicker initial="teal" />
        </div>

        <fieldset>
          <div className="flex items-baseline justify-between gap-3">
            <legend className="label">Positions needed</legend>
            {positions.length > 1 && (
              <button
                type="button"
                className="text-sm font-medium text-brand hover:underline"
                onClick={() => setChecked(allPicked ? new Set() : new Set(positions.map((p) => p.id)))}
              >
                {allPicked ? "Deselect all" : "Select all"}
              </button>
            )}
          </div>
          <p className="mb-2 text-xs text-slate-500">Check each position this show type uses and how many a game needs.</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {positions.map((p) => (
              <li key={p.id} className={`flex items-center gap-3 px-3 py-2 ${checked.has(p.id) ? "bg-brand-light/40" : ""}`}>
                <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="positionIds"
                    value={p.id}
                    checked={checked.has(p.id)}
                    onChange={() => toggle(p.id)}
                    className="h-4 w-4 accent-brand"
                  />
                  <span className="truncate">{p.name}</span>
                </label>
                {checked.has(p.id) && (
                  <input
                    type="number"
                    name={`count-${p.id}`}
                    min={1}
                    max={30}
                    defaultValue={defaultCount(p)}
                    className="w-14 rounded-md border border-slate-300 px-1 py-0.5 text-right text-sm"
                    aria-label={`Number of ${p.name}`}
                  />
                )}
              </li>
            ))}
            {extra.map((name) => (
              <li key={name} className="flex items-center gap-3 bg-brand-light/40 px-3 py-2 text-sm">
                <input type="hidden" name="newPositions" value={name} />
                <span className="min-w-0 flex-1 truncate">
                  {name} <span className="text-xs text-slate-500">new position</span>
                </span>
                <button
                  type="button"
                  className="text-xs font-medium text-red-700 hover:underline"
                  onClick={() => setExtra(extra.filter((e) => e !== name))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addExtra();
                }
              }}
              maxLength={60}
              className="input min-w-0 flex-1"
              placeholder="Another position, e.g. Drone operator"
              aria-label="New position name"
            />
            <button type="button" className="btn-secondary" onClick={addExtra} disabled={!draft.trim()}>
              Add to List
            </button>
          </div>
        </fieldset>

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

      <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        <span className="text-xs text-slate-500">
          {total} {total === 1 ? "position" : "positions"} picked
        </span>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={close}>
            Cancel
          </button>
          <button className="btn-primary" disabled={pending || !!state?.ok}>
            {pending ? "Adding…" : "Add show type"}
          </button>
        </div>
      </div>
    </form>
  );
}
