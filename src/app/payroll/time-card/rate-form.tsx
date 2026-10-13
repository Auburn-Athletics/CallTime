"use client";

import { useActionState } from "react";
import { setPositionRate } from "@/app/actions";
import { rateInput } from "@/lib/money";
import { perHour, RATE_FIELD, RATE_KIND_LABEL, RATE_KINDS, type RateKind, type RateSet } from "@/lib/pay";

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

function RateInput({ kind, rates, label }: { kind: RateKind; rates: RateSet; label: string }) {
  const unit = perHour(kind) ? "/hr" : "/game";
  return (
    <label className="block text-xs text-slate-500">
      {RATE_KIND_LABEL[kind]}
      <span className="relative mt-0.5 flex items-center">
        <span className="pointer-events-none absolute left-3 text-sm text-slate-500">$</span>
        <input
          name={RATE_FIELD[kind]}
          inputMode="decimal"
          defaultValue={rateInput(rates[kind])}
          placeholder="0.00"
          className={`input w-full pl-6 text-right tabular-nums ${unit === "/hr" ? "pr-10" : "pr-14"}`}
          aria-label={`${label} ${RATE_KIND_LABEL[kind].toLowerCase()} rate`}
        />
        <span className="pointer-events-none absolute right-3 text-xs text-slate-500">{unit}</span>
      </span>
    </label>
  );
}

/** A position's digital, VB, linear and football rates, with the option to give them to everyone already in the position. */
export function PositionRateForm({
  positionId,
  name,
  rates,
  staffCount,
  differ,
}: {
  positionId: number;
  name: string;
  rates: RateSet;
  staffCount: number;
  differ: number;
}) {
  const [state, action, pending] = useActionState(setPositionRate, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="positionId" value={positionId} />
      <div className="grid grid-cols-2 gap-2">
        {RATE_KINDS.map((k) => (
          <RateInput key={k} kind={k} rates={rates} label={name} />
        ))}
      </div>
      <button className="btn-primary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      {staffCount > 0 && (
        <label className="flex items-start gap-2 text-xs text-slate-600">
          <input type="checkbox" name="applyToStaff" className="mt-0.5 h-4 w-4 accent-brand" />
          <span>
            Also give these rates to the {staffCount} {staffCount === 1 ? "person" : "people"} already in this position
            {differ > 0 && (
              <span className="text-amber-700">
                {" "}
                ({differ} {differ === 1 ? "has" : "have"} different rates now)
              </span>
            )}
          </span>
        </label>
      )}
      <Feedback state={state} />
    </form>
  );
}
