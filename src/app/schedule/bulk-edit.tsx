"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, useTransition, type ReactNode } from "react";
import { bulkDeleteShifts, bulkEditShifts, type BulkEditInput } from "@/app/actions/bulk-shifts";
import { Modal } from "./add-shift";

// Bulk Edit on the Schedule (Jake, 2026-11-26): Edit puts the Positions and Employees views into edit mode, where every
// shift box has a check box and each day has Select All. The bar at the bottom changes the checked shifts together.

type Ctx = {
  editing: boolean;
  selected: Set<number>;
  toggle: (ids: number[], on: boolean) => void;
  /** The shifts Edit may change; null = any (administrators). Full-Time Staff get Training and Clock-In shifts only. */
  editable: Set<number> | null;
};

const BulkCtx = createContext<Ctx>({ editing: false, selected: new Set(), toggle: () => {}, editable: null });

type Choice = { id: number; name: string };

export function BulkEditProvider({
  positions,
  people,
  editableShiftIds,
  children,
}: {
  positions: Choice[];
  people: Choice[];
  editableShiftIds: number[] | null;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const ctx = useMemo<Ctx>(
    () => ({
      editing,
      selected,
      editable: editableShiftIds ? new Set(editableShiftIds) : null,
      toggle: (ids, on) =>
        setSelected((prev) => {
          const next = new Set(prev);
          for (const id of ids)
            if (on) next.add(id);
            else next.delete(id);
          return next;
        }),
    }),
    [editing, selected, editableShiftIds],
  );
  const stop = () => {
    setEditing(false);
    setSelected(new Set());
  };
  return (
    <BulkCtx.Provider value={ctx}>
      <ToggleCtx.Provider value={{ editing, start: () => setEditing(true), stop }}>
        {children}
        {editing && <BulkEditBar positions={positions} people={people} selected={selected} clear={() => setSelected(new Set())} done={stop} />}
      </ToggleCtx.Provider>
    </BulkCtx.Provider>
  );
}

const ToggleCtx = createContext<{ editing: boolean; start: () => void; stop: () => void }>({ editing: false, start: () => {}, stop: () => {} });

/** The Edit button in the Schedule's view bar; Done Editing while edit mode is on. */
export function BulkEditButton() {
  const { editing, start, stop } = useContext(ToggleCtx);
  return (
    <button type="button" onClick={editing ? stop : start} aria-pressed={editing} className={editing ? "btn-primary" : "btn-secondary"}>
      {editing ? "Done Editing" : "Edit"}
    </button>
  );
}

/**
 * A shift box. In edit mode it gets a check box, and clicking anything on it checks or unchecks it instead of opening
 * the crew picker. `ids` is more than one shift when the box stands for several open spots.
 */
export function SelectableShift({ ids, label, children }: { ids: number[]; label: string; children: ReactNode }) {
  const { editing, selected, toggle, editable } = useContext(BulkCtx);
  ids = editable ? ids.filter((id) => editable.has(id)) : ids;
  if (!editing || !ids.length) return <>{children}</>;
  const on = ids.every((id) => selected.has(id));
  return (
    <label className={`relative block cursor-pointer rounded-md ${on ? "ring-2 ring-brand ring-offset-1" : ""}`}>
      <input
        type="checkbox"
        className="absolute top-1 right-1 z-10 h-4 w-4 accent-[var(--color-brand)]"
        checked={on}
        onChange={(e) => toggle(ids, e.target.checked)}
        aria-label={`Select ${label}`}
      />
      {/* The box itself can't be clicked through while editing, so a click checks it rather than opening the picker. */}
      <span className="pointer-events-none block pr-6" inert>
        {children}
      </span>
    </label>
  );
}

/** Select All for one day's column, shown in the day header while editing. */
export function DaySelectAll({ ids, day }: { ids: number[]; day: string }) {
  const { editing, selected, toggle, editable } = useContext(BulkCtx);
  ids = editable ? ids.filter((id) => editable.has(id)) : ids;
  if (!editing || !ids.length) return null;
  const all = ids.every((id) => selected.has(id));
  return (
    <label className="mt-1 flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-600">
      <input
        type="checkbox"
        className="h-3.5 w-3.5"
        checked={all}
        onChange={(e) => toggle(ids, e.target.checked)}
        aria-label={`Select all shifts on ${day}`}
      />
      Select All
    </label>
  );
}

const KEEP = "";

function BulkEditBar({
  positions,
  people,
  selected,
  clear,
  done,
}: {
  positions: Choice[];
  people: Choice[];
  selected: Set<number>;
  clear: () => void;
  done: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const count = selected.size;

  const run = (job: () => Promise<{ ok?: string; error?: string }>) =>
    start(async () => {
      setMessage(null);
      const r = await job();
      setMessage(r);
      if (r.ok) {
        setOpen(false);
        clear();
        router.refresh();
      }
    });

  const save = (form: FormData) => {
    const text = (k: string) => String(form.get(k) ?? "");
    const person = text("person");
    const input: BulkEditInput = {
      shiftIds: [...selected],
      callTime: text("callTime") || undefined,
      endTime: text("endTime") || undefined,
      positionId: text("positionId") ? Number(text("positionId")) : undefined,
      person: person === KEEP ? undefined : person === "open" ? "open" : Number(person),
      pickup: text("pickup") === "yes" ? "yes" : text("pickup") === "no" ? "no" : undefined,
    };
    run(() => bulkEditShifts(input));
  };

  return (
    <>
      <div
        role="region"
        aria-label="Bulk Edit"
        className="fixed bottom-3 left-1/2 z-40 w-[min(46rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur print:hidden"
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm font-medium" aria-live="polite">
            {count ? `${count} ${count === 1 ? "shift" : "shifts"} selected` : "Check shifts to change, or use Select All on a day."}
            {message?.ok && !open && <span className="ml-2 font-normal text-emerald-700">{message.ok}</span>}
            {message?.error && !open && <span className="ml-2 font-normal text-red-700">{message.error}</span>}
          </p>
          {count > 0 && (
            <button type="button" className="btn-secondary btn-sm" onClick={clear}>
              Clear
            </button>
          )}
          <button
            type="button"
            className="btn-danger btn-sm"
            disabled={!count || pending}
            onClick={() => {
              if (window.confirm(`Delete ${count} ${count === 1 ? "shift" : "shifts"}? Crew on published ones are told right away.`))
                run(() => bulkDeleteShifts({ shiftIds: [...selected] }));
            }}
          >
            Delete
          </button>
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={!count || pending}
            onClick={() => {
              setMessage(null);
              setOpen(true);
            }}
          >
            Edit {count || ""} {count === 1 ? "Shift" : "Shifts"}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={done}>
            Done
          </button>
        </div>
      </div>
      {/* Room under the schedule so the bar doesn't cover the last row. */}
      <div className="h-20 print:hidden" aria-hidden />
      {open && (
        <Modal title={`Edit ${count} ${count === 1 ? "Shift" : "Shifts"}`} close={() => setOpen(false)}>
          <form action={save} className="space-y-4 p-4 sm:p-6">
            <p className="text-sm text-slate-600">
              Anything left blank stays the same on each shift. Changed shifts wait for Publish to notify the crew.
            </p>
            <div className="flex gap-3">
              <label className="block min-w-0 flex-1 text-sm">
                <span className="label">Call Time</span>
                <input type="time" name="callTime" className="input" />
              </label>
              <label className="block min-w-0 flex-1 text-sm">
                <span className="label">End Time</span>
                <input type="time" name="endTime" className="input" />
              </label>
            </div>
            <label className="block text-sm">
              <span className="label">Position</span>
              <select name="positionId" className="input" defaultValue={KEEP}>
                <option value={KEEP}>Leave the same</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="label">Who&apos;s Working</span>
              <select name="person" className="input" defaultValue={KEEP}>
                <option value={KEEP}>Leave the same</option>
                <option value="open">Nobody (empty the shifts)</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm">
              <span className="label">Open Shift</span>
              <select name="pickup" className="input" defaultValue={KEEP}>
                <option value={KEEP}>Leave the same</option>
                <option value="yes">Post empty ones as Open Shifts</option>
                <option value="no">Take empty ones off Open Shifts</option>
              </select>
            </label>
            {message?.error && (
              <p role="alert" className="text-sm text-red-700">
                {message.error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={pending}>
                {pending ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
