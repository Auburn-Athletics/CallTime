"use client";

import { useActionState } from "react";
import { setPositionRate } from "@/app/actions";
import { rateInput } from "@/lib/money";
import { perHour, plainKind, plainUnit, RATE_FIELD, rateKindLabel, RATE_KINDS, type RateSet } from "@/lib/pay";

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

function RateInput({
  name,
  heading,
  cents,
  unit,
  ariaLabel,
}: {
  name: string;
  heading: string;
  cents: number | null | undefined;
  unit: string;
  ariaLabel: string;
}) {
  return (
    <label className="block text-xs text-slate-500">
      {heading}
      <span className="relative mt-0.5 flex items-center">
        <span className="pointer-events-none absolute left-3 text-sm text-slate-500">$</span>
        <input
          name={name}
          inputMode="decimal"
          defaultValue={rateInput(cents)}
          placeholder="0.00"
          className={`input w-full pl-6 text-right tabular-nums ${unit === "/hr" ? "pr-10" : "pr-14"}`}
          aria-label={ariaLabel}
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
  hourlyOnly = false,
  tesCents,
}: {
  positionId: number;
  name: string;
  rates: RateSet;
  staffCount: number;
  differ: number;
  /** Office Hours, Training: one hourly rate, for students and for TES. */
  hourlyOnly?: boolean;
  tesCents?: number | null;
}) {
  const [state, action, pending] = useActionState(setPositionRate, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="positionId" value={positionId} />
      <div className="grid grid-cols-2 gap-2">
        {hourlyOnly ? (
          <>
            <RateInput
              name="rate"
              heading={`${plainKind()} rate · Students`}
              cents={rates.hourly}
              unit={plainUnit()}
              ariaLabel={`${name} student ${plainKind().toLowerCase()} rate`}
            />
            <RateInput
              name="tes"
              heading={`${plainKind()} rate · TES`}
              cents={tesCents}
              unit={plainUnit()}
              ariaLabel={`${name} TES ${plainKind().toLowerCase()} rate`}
            />
          </>
        ) : (
          RATE_KINDS.map((k) => (
            <RateInput
              key={k}
              name={RATE_FIELD[k]}
              heading={rateKindLabel(k)}
              cents={rates[k]}
              unit={perHour(k) ? "/hr" : "/game"}
              ariaLabel={`${name} ${rateKindLabel(k).toLowerCase()} rate`}
            />
          ))
        )}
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
