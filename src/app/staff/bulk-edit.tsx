"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { bulkAssign } from "@/app/actions";
import { XIcon } from "@/components/ui";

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

/** "Reese Adams" → "RA", the letters on a photo-less avatar, so voice control can say what's shown. */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** A person's photo on the staff list; tapping it checks them for Bulk edit (a green check). */
export function SelectAvatar({ id, name, size, children }: { id: number; name: string; size: number; children: ReactNode }) {
  const { checked, toggle } = useBulk();
  const on = checked.has(id);
  return (
    <button
      type="button"
      onClick={() => toggle(id)}
      aria-pressed={on}
      aria-label={`${initials(name)}, ${on ? "uncheck" : "check"} ${name} for Bulk Edit`}
      title={on ? "Checked for Bulk Edit" : "Tap to check for Bulk Edit"}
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
      {/* Shows once two or more people are checked (Jake, 2026-10-14). The pop-up stays mounted so it can finish after the checks clear. */}
      {checked.size >= 2 && (
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setRound((r) => r + 1);
            setTimeout(() => dialog.current?.showModal());
          }}
        >
          Bulk Edit ({checked.size})
        </button>
      )}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Bulk Edit"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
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
  const [chosenPositions, setPositions] = useState<Set<number>>(new Set());
  // Show levels picked for each position, as "positionId:showTypeId".
  const [levels, setLevels] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (state?.ok) {
      set([]);
      setTimeout(close, 1200);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const unchecked = shown.filter((p) => !checked.has(p.id)).length;
  const toggle = (set: typeof setPositions, id: number) =>
    set((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const picks = positions.filter((p) => chosenPositions.has(p.id));
  const leveled = picks.filter((p) => !p.hourlyOnly);
  // A show type works for a position it uses (one with no positions set uses them all).
  const uses = (t: ShowType, positionId: number) => !t.positionIds.length || t.positionIds.includes(positionId);
  const fitsFor = (positionId: number) => showTypes.filter((t) => uses(t, positionId));
  const key = (positionId: number, showTypeId: number) => `${positionId}:${showTypeId}`;
  const levelsOf = (positionId: number) => fitsFor(positionId).filter((t) => levels.has(key(positionId, t.id)));
  // Positions with no show level checked: nothing to add them to, or (taking off) they come off completely.
  const missing = leveled.filter((p) => !levelsOf(p.id).length);
  const allKeys = leveled.flatMap((p) => fitsFor(p.id).map((t) => key(p.id, t.id)));
  const allOn = allKeys.length > 0 && allKeys.every((k) => levels.has(k));
  const setMany = (keys: string[], on: boolean) =>
    setLevels((c) => {
      const next = new Set(c);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });
  const ready = picked.length > 0 && picks.length > 0 && (mode === "remove" || !missing.length);

  return (
    <form action={action} className="flex max-h-[90vh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
        <h2 className="text-lg font-semibold">Bulk Edit</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>

      <div className="space-y-6 overflow-y-auto p-4 sm:p-6">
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
            <ul className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
              {picked.map((p) => (
                <li key={p.id} className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800">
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
                {m === "add" ? "Add to positions" : "Take off positions"}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <div className="mb-1 flex items-center justify-between">
            <legend className="label mb-0">Positions{picks.length ? ` (${picks.length})` : ""}</legend>
            {picks.length > 0 && (
              <button type="button" className="text-sm font-medium text-slate-500 hover:underline" onClick={() => setPositions(new Set())}>
                Clear
              </button>
            )}
          </div>
          <div className="max-h-56 gap-x-2 overflow-y-auto rounded-lg border border-slate-200 p-1 sm:columns-2">
            {positions.map((p) => (
              <label key={p.id} className="flex break-inside-avoid items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-slate-50">
                <input
                  type="checkbox"
                  name="positionIds"
                  value={p.id}
                  checked={chosenPositions.has(p.id)}
                  onChange={() => toggle(setPositions, p.id)}
                />
                {p.name}
              </label>
            ))}
          </div>
          {picks.some((p) => p.hourlyOnly) && (
            <p className="mt-1 text-xs text-slate-500">
              {picks
                .filter((p) => p.hourlyOnly)
                .map((p) => p.name)
                .join(", ")}{" "}
              {picks.filter((p) => p.hourlyOnly).length === 1 ? "is" : "are"} paid by the hour and not tied to show types.
            </p>
          )}
        </fieldset>

        {leveled.length > 0 && (
          <fieldset>
            <div className="mb-1 flex items-center justify-between">
              <legend className="label mb-0">Show levels</legend>
              {allKeys.length > 1 && (
                <button type="button" className="text-sm font-medium text-brand hover:underline" onClick={() => setMany(allKeys, !allOn)}>
                  {allOn ? "Uncheck all" : "Check all"}
                </button>
              )}
            </div>
            <p className="mb-2 text-xs text-slate-500">
              {mode === "add" ? "Pick the show types each position is ready for." : "Pick the show types to take each position off."}
            </p>
            <div className="space-y-2">
              {leveled.map((p) => {
                const fits = fitsFor(p.id);
                const keys = fits.map((t) => key(p.id, t.id));
                const on = levelsOf(p.id).length;
                return (
                  <div key={p.id} className="rounded-lg border border-slate-200 p-2">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-sm font-semibold">{p.name}</p>
                      {fits.length > 1 && (
                        <button
                          type="button"
                          className="text-xs font-medium text-brand hover:underline"
                          onClick={() => setMany(keys, on !== fits.length)}
                        >
                          {on === fits.length ? "None" : "All"}
                        </button>
                      )}
                    </div>
                    {fits.length ? (
                      <div className="grid gap-x-2 sm:grid-cols-2">
                        {fits.map((t) => (
                          <label key={t.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-slate-50">
                            <input
                              type="checkbox"
                              name="levels"
                              value={key(p.id, t.id)}
                              checked={levels.has(key(p.id, t.id))}
                              onChange={(e) => setMany([key(p.id, t.id)], e.target.checked)}
                            />
                            {t.name}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className="px-1 text-xs text-slate-500">No show type uses {p.name} yet.</p>
                    )}
                    {!on && fits.length > 0 && (
                      <p className={`px-1 text-xs ${mode === "add" ? "text-amber-700" : "text-slate-500"}`}>
                        {mode === "add" ? "Check at least one." : `With none checked, ${p.name} comes off completely.`}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>
        )}

        {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
        {state?.ok && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.ok}</p>}
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-4">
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
