"use client";

import { useActionState, useRef } from "react";
import { saveGamePay } from "./game-pay-actions";

export type GamePayRow = {
  positionId: number;
  name: string;
  /** The position's usual rate on this game, in cents, and how it reads ("$15.50/hr digital"). */
  usualCents: number | null;
  usualLabel: string | null;
  /** This game's own rate, when set. */
  gameCents: number | null;
};

/**
 * Pay for This Game (Jake, 2026-10-29): a different rate for each position on this game, such as
 * extra pay over a holiday or school break. Payroll and the schedule budget use it; employees never see pay.
 */
export function GamePay({ eventId, unit, rows, heading }: { eventId: number; unit: string; rows: GamePayRow[]; heading?: string }) {
  const [state, action, pending] = useActionState(saveGamePay, null);
  const form = useRef<HTMLFormElement>(null);
  const extra = useRef<HTMLInputElement>(null);
  // Fills every box with its usual rate plus the amount typed, a quick holiday bump.
  const addToAll = () => {
    const add = Math.round(Number(extra.current?.value || 0) * 100);
    if (!form.current || !add) return;
    for (const r of rows) {
      const box = form.current.elements.namedItem(`rate_${r.positionId}`) as HTMLInputElement | null;
      if (box && r.usualCents != null) box.value = ((r.usualCents + add) / 100).toFixed(2);
    }
  };
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="eventId" value={eventId} />
      {heading && <h3 className="text-sm font-semibold">{heading}</h3>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">Add</span>
        <span className="relative">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500">$</span>
          <input
            ref={extra}
            type="number"
            min={0}
            step={0.01}
            inputMode="decimal"
            placeholder="0.00"
            aria-label="Amount to add"
            className="input w-28 pl-7"
          />
        </span>
        <span className="text-slate-600">to every usual rate</span>
        <button type="button" onClick={addToAll} className="btn-secondary btn-sm">
          Fill In
        </button>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium">Position</th>
            <th className="py-1 font-medium">Usual rate</th>
            <th className="py-1 font-medium">This game ({unit})</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.positionId}>
              <td className="py-1.5 pr-2 font-medium">
                <input type="hidden" name="positionId" value={r.positionId} />
                {r.name}
              </td>
              <td className="py-1.5 pr-2 text-slate-600 tabular-nums">{r.usualLabel ?? "No rate set"}</td>
              <td className="py-1.5">
                <span className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500">$</span>
                  <input
                    name={`rate_${r.positionId}`}
                    type="number"
                    min={0}
                    max={9999}
                    step={0.01}
                    inputMode="decimal"
                    defaultValue={r.gameCents == null ? "" : (r.gameCents / 100).toFixed(2)}
                    placeholder={r.usualCents == null ? "0.00" : (r.usualCents / 100).toFixed(2)}
                    aria-label={`${r.name} rate for this game`}
                    className={`input w-28 pl-7 ${r.gameCents != null ? "ring-2 ring-amber-300" : ""}`}
                  />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save Pay"}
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
      </div>
    </form>
  );
}
