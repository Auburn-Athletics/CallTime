"use client";

import { startTransition, useActionState, useState } from "react";
import { editPosition } from "@/app/actions";
import type { RateSet } from "@/lib/pay";
import { HourlyOnlyBoxes, RateBoxes } from "./rate-boxes";
import { ShowTypePicks } from "./show-type-picks";

/** A position's name with an Edit button that opens its name, its rates and the show types that use it for changes. */
export function EditPosition({
  id,
  name,
  rates,
  staff,
  hourlyOnly = false,
  tesCents = null,
  showTypes = [],
  uses = [],
  defaultCount = 1,
  someGames = false,
}: {
  id: number;
  name: string;
  rates: RateSet;
  staff: number;
  hourlyOnly?: boolean;
  tesCents?: number | null;
  /** Every show type, to check the ones that use this position (Jake, 2026-10-14). */
  showTypes?: { id: number; name: string }[];
  /** The show types that use it now, and how many a game needs. */
  uses?: { showTypeId: number; count: number }[];
  /** How many a show type starts with when this position is added to it. */
  defaultCount?: number;
  /** Only on some games, like Observe (Jake, 2026-11-01). */
  someGames?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [single, setSingle] = useState(hourlyOnly);
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const result = await editPosition(prev, form);
    if (result.ok) {
      setEditing(false);
      setJustSaved(true);
    }
    return result;
  }, null);

  if (!editing)
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium">{name}</span>
        <button
          type="button"
          onClick={() => {
            setJustSaved(false);
            setEditing(true);
          }}
          className="text-xs text-slate-500 hover:text-brand hover:underline"
          aria-label={`Edit ${name}`}
        >
          Edit
        </button>
        {justSaved && (
          <span className="text-xs text-emerald-700" role="status">
            Saved.
          </span>
        )}
      </div>
    );
  return (
    <form
      // Submitted by hand so an error doesn't wipe what was typed.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-2"
    >
      <input type="hidden" name="id" value={id} />
      <label className="block text-sm">
        <span className="label">Position name</span>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it */}
        <input name="name" required maxLength={60} defaultValue={name} autoFocus className="input py-1" />
      </label>
      <label className="block text-sm">
        <span className="label">Default crew size</span>
        <input name="defaultCount" type="number" min={1} max={30} defaultValue={defaultCount} className="input w-24 py-1" />
        <span className="mt-0.5 block text-xs text-slate-500">How many a show type starts with when this position is added to it.</span>
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" name="someGames" defaultChecked={someGames} className="h-4 w-4 accent-brand" />
        Only Some Games: new games start with it unchecked, and imports leave it off (like Observe)
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-600">
        <input type="checkbox" name="hourlyOnly" checked={single} onChange={(e) => setSingle(e.target.checked)} className="h-4 w-4 accent-brand" />
        Hourly only: one hourly rate for every show type (like Office Hours)
      </label>
      {single ? <HourlyOnlyBoxes label={name} student={rates.hourly} tes={tesCents} dense /> : <RateBoxes label={name} rates={rates} dense />}
      {showTypes.length > 0 && (
        <>
          <input type="hidden" name="showTypesSent" value="1" />
          <ShowTypePicks
            showTypes={showTypes}
            initial={uses}
            legend="Show Types that use it"
            hint="Check each show type and how many a game needs. Unchecking one doesn't change games already scheduled."
          />
        </>
      )}
      {staff > 0 && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" name="applyToStaff" className="h-4 w-4 accent-brand" />
          Also give these rates to the {staff} {staff === 1 ? "person" : "people"} already approved for it
        </label>
      )}
      <div className="flex gap-2">
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
      {state?.error && (
        <p className="text-xs text-red-700" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
