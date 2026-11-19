"use client";

import { useActionState } from "react";
import { setPayPeriodLock } from "./lock-actions";

/**
 * Close Pay Period (security review, 2026-11-18): after payroll is sent, an administrator closes the period so its
 * clock times can't change. Reopening moves the closed day back to the day before this period.
 */
export function PayPeriodLock({
  from,
  to,
  lockedThrough,
  ended,
  canChange,
}: {
  from: string;
  to: string;
  lockedThrough: string | null;
  ended: boolean;
  canChange: boolean;
}) {
  const [state, action, pending] = useActionState(setPayPeriodLock, null);
  const closed = lockedThrough != null && lockedThrough >= to;
  const partly = lockedThrough != null && !closed && lockedThrough >= from;
  // Reopening this period keeps the ones before it closed.
  const before = new Date(`${from}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  const dayBefore = before.toISOString().slice(0, 10);
  return (
    <form action={action} className="card mb-6 flex flex-wrap items-center gap-3 p-4">
      <p className="flex-1 text-sm text-slate-600">
        {closed
          ? "This pay period is closed: its clock times can't be added, changed, approved or deleted."
          : partly
            ? `Closed through ${lockedThrough}: clock times up to then can't be changed.`
            : ended
              ? "Once payroll is sent, close the pay period so its clock times can't change."
              : "This pay period hasn't ended yet."}
      </p>
      {canChange && (closed || ended) && <input type="hidden" name="through" value={closed ? dayBefore : to} />}
      {canChange && closed && (
        <button className="btn-secondary" disabled={pending} title="Reopens this pay period and any closed after it">
          {pending ? "Reopening…" : "Reopen Pay Period"}
        </button>
      )}
      {canChange && !closed && ended && (
        <button className="btn-primary" disabled={pending}>
          {pending ? "Closing…" : "Close Pay Period"}
        </button>
      )}
      {state?.error && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="basis-full text-sm text-emerald-800">
          {state.ok}
        </p>
      )}
    </form>
  );
}
