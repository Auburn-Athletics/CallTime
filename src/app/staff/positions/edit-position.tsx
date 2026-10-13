"use client";

import { startTransition, useActionState, useState } from "react";
import { editPosition } from "@/app/actions";
import { rateInput } from "@/lib/money";

/** A position's name with an Edit button that opens its name and its hourly and flat rates for changes. */
export function EditPosition({
  id,
  name,
  rateCents,
  flatCents,
  staff,
}: {
  id: number;
  name: string;
  rateCents: number | null;
  flatCents: number | null;
  staff: number;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: { error?: string; ok?: string } | null, form: FormData) => {
    const result = await editPosition(prev, form);
    if (result.ok) setEditing(false);
    return result;
  }, null);

  if (!editing)
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium">{name}</span>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-xs text-slate-500 hover:text-brand hover:underline"
          aria-label={`Edit ${name}`}
        >
          Edit
        </button>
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
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm">
          <span className="label">Position name</span>
          <input name="name" required maxLength={60} defaultValue={name} autoFocus className="input py-1" />
        </label>
        <label className="block w-24 text-sm">
          <span className="label">Per hour</span>
          <input name="rate" inputMode="decimal" defaultValue={rateInput(rateCents)} placeholder="$0.00" className="input py-1" />
        </label>
        <label className="block w-24 text-sm">
          <span className="label">Flat</span>
          <input name="flat" inputMode="decimal" defaultValue={rateInput(flatCents)} placeholder="$0.00" className="input py-1" />
        </label>
      </div>
      {staff > 0 && (
        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input type="checkbox" name="applyToStaff" className="h-4 w-4 accent-brand" />
          Also give these rates to the {staff} {staff === 1 ? "person" : "people"} already approved for it
        </label>
      )}
      <div className="flex gap-2">
        <button className="btn-primary py-1" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn-secondary py-1" onClick={() => setEditing(false)}>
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
