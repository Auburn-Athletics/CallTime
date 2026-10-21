"use client";

import { useActionState } from "react";
import { saveUnitDollars } from "@/app/admin/actions";

/** Payroll › Kronos: the dollars in one unit (Jake, 2026-10-21; Auburn's is $25). */
export function UnitForm({ dollars }: { dollars: number }) {
  const [state, action, pending] = useActionState(saveUnitDollars, null);
  return (
    <form action={action} className="card mb-6 flex flex-wrap items-end gap-2 p-4 text-sm">
      <label>
        <span className="label">One Kronos unit is</span>
        <span className="relative inline-flex items-center">
          <span className="pointer-events-none absolute left-3 text-slate-500">$</span>
          <input name="dollars" inputMode="decimal" defaultValue={dollars.toFixed(2)} className="input w-28 pl-6 text-right tabular-nums" required />
        </span>
      </label>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save Unit"}
      </button>
      {state?.ok && (
        <span className="text-emerald-700" role="status">
          {state.ok}
        </span>
      )}
      {state?.error && (
        <span className="text-red-700" role="alert">
          {state.error}
        </span>
      )}
      <span className="basis-full text-xs text-slate-500">Every shift&rsquo;s pay is divided by this to get units, here and on Pay Period.</span>
    </form>
  );
}
