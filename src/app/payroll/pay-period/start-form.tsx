"use client";

import { useActionState } from "react";
import { savePayPeriodStart } from "@/app/admin/actions";

/** Payroll › Pay Period: the day pay periods count from. */
export function PayPeriodStartForm({ start }: { start: string }) {
  const [state, action, pending] = useActionState(savePayPeriodStart, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <label>
        <span className="label">First day of any pay period</span>
        <input type="date" name="start" defaultValue={start} className="input w-auto" required />
      </label>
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
