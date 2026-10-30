"use client";

import { useActionState } from "react";
import { copyShiftDetails } from "./shift-details-actions";

/** Copy one show type's Shift Details to another (Jake, 2026-10-30). */
export function CopyShiftDetails({ fromId, fromName, others }: { fromId: number; fromName: string; others: { id: number; name: string }[] }) {
  const [state, action, pending] = useActionState(copyShiftDetails, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        const to = others.find((o) => String(o.id) === new FormData(e.currentTarget).get("toId"));
        if (to && !confirm(`Copy ${fromName}'s Shift Details to ${to.name}? Any ${to.name} template for the same sport is replaced.`))
          e.preventDefault();
      }}
      className="mt-2 flex flex-wrap items-center gap-2 text-sm"
    >
      <input type="hidden" name="fromId" value={fromId} />
      <label className="flex items-center gap-2">
        <span className="text-slate-600">Copy To</span>
        <select name="toId" defaultValue="" className="input w-auto py-1">
          <option value="" disabled>
            Pick a show type
          </option>
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <button className="btn-secondary py-1" disabled={pending}>
        {pending ? "Copying…" : "Copy"}
      </button>
      {state?.ok ? (
        <span className="text-emerald-700" role="status">
          {state.ok}
        </span>
      ) : state?.error ? (
        <span className="text-red-700" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
