"use client";

import { useActionState } from "react";
import { setPscRate } from "@/app/actions";

/** A PSC's own hourly rate on their profile (administrators, Jake 2026-10-15). Blank goes back to the position rates. */
export function PscRateForm({ personId, cents }: { personId: number; cents: number | null }) {
  const [state, action, pending] = useActionState(setPscRate, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="personId" value={personId} />
      <span className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500">$</span>
        <input
          name="rate"
          type="number"
          min={0}
          max={1000}
          step={0.01}
          inputMode="decimal"
          defaultValue={cents == null ? "" : (cents / 100).toFixed(2)}
          placeholder="0.00"
          aria-label="PSC rate per hour"
          className="input w-32 pl-7"
        />
      </span>
      <span className="text-sm text-slate-500">per hour</span>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      {state?.ok ? (
        <span className="text-sm text-emerald-700" role="status">
          {state.ok}
        </span>
      ) : state?.error ? (
        <span className="text-sm text-red-700" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
