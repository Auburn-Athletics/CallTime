"use client";

import { useActionState, useState } from "react";
import { savePayPeriodStart } from "@/app/admin/actions";
import { PERIOD_LENGTHS, type PeriodLength } from "@/lib/rules";

/** Admin settings › Scheduling › Pay Period: how long pay periods are, and the day weekly and 2-week ones count from. */
export function PayPeriodStartForm({ start, length }: { start: string; length: PeriodLength }) {
  const [state, action, pending] = useActionState(savePayPeriodStart, null);
  const [picked, setPicked] = useState(length);
  const counted = picked === "weekly" || picked === "biweekly";
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <label>
        <span className="label">Pay period length</span>
        <select name="length" value={picked} onChange={(e) => setPicked(e.target.value as PeriodLength)} className="input w-auto">
          {PERIOD_LENGTHS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      {counted && (
        <label>
          <span className="label">First day of any pay period</span>
          <input type="date" name="start" defaultValue={start} className="input w-auto" required />
        </label>
      )}
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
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
    </form>
  );
}
