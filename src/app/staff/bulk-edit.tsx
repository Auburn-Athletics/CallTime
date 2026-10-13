"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { bulkAssign } from "@/app/actions";

type Shown = { id: number; name: string };
type Selection = { checked: Set<number>; toggle: (id: number) => void; set: (ids: number[]) => void; shown: Shown[]; picked: Shown[] };
const BulkContext = createContext<Selection | null>(null);

/**
 * Holds which people on the staff list are checked for Bulk edit. Checks stay
 * while the search or list changes, so people can be searched for and
 * checked one after another.
 */
export function BulkProvider({ shown, children }: { shown: Shown[]; children: ReactNode }) {
  const [checked, setChecked] = useState<Set<number>>(new Set());
  // Names of everyone seen on the list, for checked people no longer showing.
  const [names] = useState(() => new Map<number, string>());
  for (const p of shown) names.set(p.id, p.name);
  const picked = [...checked].map((id) => ({ id, name: names.get(id) ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  const toggle = (id: number) =>
    setChecked((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return <BulkContext.Provider value={{ checked, toggle, set: (ids) => setChecked(new Set(ids)), shown, picked }}>{children}</BulkContext.Provider>;
}

const useBulk = () => useContext(BulkContext)!;

/** A person's photo on the staff list; tapping it checks them for Bulk edit (a green check). */
export function SelectAvatar({ id, name, size, children }: { id: number; name: string; size: number; children: ReactNode }) {
  const { checked, toggle } = useBulk();
  const on = checked.has(id);
  return (
    <button
      type="button"
      onClick={() => toggle(id)}
      aria-pressed={on}
      aria-label={`${on ? "Uncheck" : "Check"} ${name} for bulk edit`}
      title={on ? "Checked for bulk edit" : "Tap to check for bulk edit"}
      className="relative z-10 shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
      style={{ width: size, height: size }}
    >
      {children}
      {on && (
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-emerald-600 text-white ring-2 ring-emerald-600 ring-offset-1">
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={3} className="h-1/2 w-1/2" aria-hidden>
            <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      )}
    </button>
  );
}

type ShowType = { id: number; name: string; positionIds: number[] };
type Position = { id: number; name: string; hourlyOnly: boolean };

/** The Bulk edit button under Export, and its pop-up for adding the checked people to a position and show types. */
export function BulkEditButton({ positions, showTypes }: { positions: Position[]; showTypes: ShowType[] }) {
  const { checked } = useBulk();
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <button
        type="button"
        className={checked.size ? "btn-primary" : "btn-secondary"}
        onClick={() => {
          setRound((r) => r + 1);
          setTimeout(() => dialog.current?.showModal());
        }}
      >
        Bulk edit{checked.size ? ` (${checked.size})` : ""}
      </button>
      <dialog
        ref={dialog}
        aria-label="Bulk edit"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <BulkEditForm key={round} positions={positions} showTypes={showTypes} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function BulkEditForm({ positions, showTypes, close }: { positions: Position[]; showTypes: ShowType[]; close: () => void }) {
  const { checked, set, shown, picked } = useBulk();
  const [state, action, pending] = useActionState(bulkAssign, null);
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [positionId, setPositionId] = useState(0);
  const [types, setTypes] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (state?.ok) {
      set([]);
      setTimeout(close, 1200);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const unchecked = shown.filter((p) => !checked.has(p.id)).length;
  const position = positions.find((p) => p.id === positionId);
  // Show types that use the position (a show type with no positions set uses them all).
  const fits = showTypes.filter((t) => !t.positionIds.length || t.positionIds.includes(positionId));
  const toggleType = (id: number) =>
    setTypes((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const chosen = fits.filter((t) => types.has(t.id));
  const ready = picked.length > 0 && !!position && (mode === "remove" || position.hourlyOnly || chosen.length > 0);

  return (
    <form action={action} className="flex max-h-[90vh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold">Bulk edit</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          ✕
        </button>
      </div>

      <div className="space-y-5 overflow-y-auto p-5">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {picked.length} {picked.length === 1 ? "person" : "people"} checked
            </p>
            <div className="flex gap-2 text-sm">
              {unchecked > 0 && (
                <button type="button" className="font-medium text-brand hover:underline" onClick={() => set([...checked, ...shown.map((p) => p.id)])}>
                  Check all {shown.length} showing
                </button>
              )}
              {picked.length > 0 && (
                <button type="button" className="font-medium text-slate-500 hover:underline" onClick={() => set([])}>
                  Clear
                </button>
              )}
            </div>
          </div>
          {picked.length ? (
            <ul className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
              {picked.map((p) => (
                <li key={p.id} className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                  <input type="hidden" name="personIds" value={p.id} />
                  {p.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
              Tap people&apos;s photos on the list to check them, or check everyone showing.
            </p>
          )}
        </div>

        <fieldset>
          <legend className="label">Change</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["add", "remove"] as const).map((m) => (
              <label
                key={m}
                className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium ${mode === m ? "border-brand bg-brand text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}
              >
                <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                {m === "add" ? "Add to position" : "Take off position"}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="block text-sm">
          <span className="label">Position</span>
          <select
            name="positionId"
            className="input"
            value={positionId || ""}
            onChange={(e) => {
              setPositionId(Number(e.target.value));
              setTypes(new Set());
            }}
          >
            <option value="" disabled>
              Pick a position
            </option>
            {positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>

        {position &&
          (position.hourlyOnly ? (
            <p className="text-sm text-slate-600">{position.name} is paid by the hour and isn&apos;t tied to show types.</p>
          ) : (
            <fieldset>
              <div className="mb-1 flex items-center justify-between">
                <legend className="label mb-0">Show types</legend>
                {fits.length > 1 && (
                  <button
                    type="button"
                    className="text-sm font-medium text-brand hover:underline"
                    onClick={() => setTypes(chosen.length === fits.length ? new Set() : new Set(fits.map((t) => t.id)))}
                  >
                    {chosen.length === fits.length ? "Uncheck all" : "Check all"}
                  </button>
                )}
              </div>
              {fits.length ? (
                <div className="grid gap-1 sm:grid-cols-2">
                  {fits.map((t) => (
                    <label key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
                      <input type="checkbox" name="showTypeIds" value={t.id} checked={types.has(t.id)} onChange={() => toggleType(t.id)} />
                      {t.name}
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-600">No show type uses {position.name} yet.</p>
              )}
              {mode === "remove" && (
                <p className="mt-1 text-xs text-slate-500">
                  {chosen.length
                    ? `They keep ${position.name} on any other show types.`
                    : `With no show types checked, ${position.name} comes off them completely.`}
                </p>
              )}
            </fieldset>
          ))}

        {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        {state?.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.ok}</p>}
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
        <button type="button" onClick={close} className="btn-secondary">
          Cancel
        </button>
        <button className="btn-primary" disabled={!ready || pending}>
          {pending
            ? "Saving…"
            : `${mode === "add" ? "Add" : "Update"} ${picked.length || ""} ${picked.length === 1 ? "person" : "people"}`.replace("  ", " ")}
        </button>
      </div>
    </form>
  );
}
