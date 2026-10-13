"use client";

import { useActionState } from "react";
import { setPersonRate, setPositionRate } from "@/app/actions";

function Feedback({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="text-xs text-red-700" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="text-xs text-emerald-700" role="status">
        {state.ok}
      </p>
    );
  return null;
}

function RateInput({ defaultValue, label }: { defaultValue: string; label: string }) {
  return (
    <span className="relative inline-flex items-center">
      <span className="pointer-events-none absolute left-3 text-sm text-slate-500">$</span>
      <input
        name="rate"
        inputMode="decimal"
        defaultValue={defaultValue}
        placeholder="0.00"
        className="input w-28 pr-10 pl-6 text-right tabular-nums"
        aria-label={label}
      />
      <span className="pointer-events-none absolute right-3 text-xs text-slate-500">/hr</span>
    </span>
  );
}

/** A position's hourly rate, with the option to give it to everyone already in the position. */
export function PositionRateForm({
  positionId,
  name,
  rate,
  staffCount,
  differ,
}: {
  positionId: number;
  name: string;
  rate: string;
  staffCount: number;
  differ: number;
}) {
  const [state, action, pending] = useActionState(setPositionRate, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="positionId" value={positionId} />
      <div className="flex flex-wrap items-center gap-2">
        <RateInput defaultValue={rate} label={`${name} hourly rate`} />
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
      {staffCount > 0 && (
        <label className="flex items-start gap-2 text-xs text-slate-600">
          <input type="checkbox" name="applyToStaff" className="mt-0.5 h-4 w-4 accent-brand" />
          <span>
            Also give this rate to the {staffCount} {staffCount === 1 ? "person" : "people"} already in this position
            {differ > 0 && (
              <span className="text-amber-700">
                {" "}
                ({differ} {differ === 1 ? "has" : "have"} a different rate now)
              </span>
            )}
          </span>
        </label>
      )}
      <Feedback state={state} />
    </form>
  );
}

/** One person's rate for one position. */
export function PersonRateForm({ personId, positionId, label, rate }: { personId: number; positionId: number; label: string; rate: string }) {
  const [state, action, pending] = useActionState(setPersonRate, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="positionId" value={positionId} />
      <RateInput defaultValue={rate} label={label} />
      <button className="btn-secondary px-3 py-1.5 text-xs" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <Feedback state={state} />
    </form>
  );
}
