"use client";

import { useActionState, useState } from "react";
import { useActionDone } from "@/components/toaster";
import { formatShortDay, formatTime } from "@/lib/time";
import { setPayPeriodLock, undoPayPeriodLock } from "./lock-actions";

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
  lastChange,
  canUndo,
  openItems = [],
}: {
  from: string;
  to: string;
  lockedThrough: string | null;
  ended: boolean;
  canChange: boolean;
  /** Who last closed or reopened pay periods, from the activity log. */
  lastChange?: { by: string | null; at: string; closed: boolean } | null;
  /** There is a last close or reopen to take back (Dec 2 list, Jake). */
  canUndo?: boolean;
  /** What Fix Before Payroll still lists for this period. Closing warns about it but isn't blocked (Dec 21 list, Jake). */
  openItems?: { label: string; count: number }[];
}) {
  const [state, action, pending] = useActionState(setPayPeriodLock, null);
  // Close and Reopen ask first (Nov 27 list, Jake): one stray click used to lock or unlock clock times.
  const [asking, setAsking] = useState(false);
  useActionDone(state, { onOk: () => setAsking(false) });
  const [undoState, undo, undoing] = useActionState(undoPayPeriodLock, null);
  useActionDone(undoState, {});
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
      {canChange && (closed || ended) && !asking && (
        <button type="button" className={closed ? "btn-secondary" : "btn-primary"} onClick={() => setAsking(true)}>
          {closed ? "Reopen Pay Period" : "Close Pay Period"}
        </button>
      )}
      {canChange && (closed || ended) && asking && (
        <div className="basis-full rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="group" aria-label="Confirm">
          <p className="font-medium">
            {closed
              ? "Reopen this pay period? Its clock times (and any closed after it) can be changed again."
              : "Close this pay period? Its clock times can't be added, changed, approved or deleted until it's reopened."}
          </p>
          {!closed && openItems.length > 0 && (
            <div className="mt-2">
              <p className="font-medium">Still open in this pay period:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-6">
                {openItems.map((w) => (
                  <li key={w.label}>
                    {w.count} {w.label}
                  </li>
                ))}
              </ul>
              <p className="mt-1">Closing now locks these as they are. Fix them first, or close anyway.</p>
            </div>
          )}
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-secondary btn-sm" onClick={() => setAsking(false)} disabled={pending}>
              Cancel
            </button>
            <button className={closed ? "btn-secondary btn-sm" : "btn-primary btn-sm"} disabled={pending}>
              {closed ? (pending ? "Reopening…" : "Yes, Reopen") : pending ? "Closing…" : openItems.length ? "Close Anyway" : "Yes, Close It"}
            </button>
          </div>
        </div>
      )}
      {canChange && canUndo && !asking && (
        <button type="submit" formAction={undo} formNoValidate className="btn-secondary btn-sm" disabled={pending || undoing}>
          {undoing ? "Undoing…" : "Undo Last Change"}
        </button>
      )}
      {lastChange && (lockedThrough != null || !lastChange.closed) && (
        <p className="basis-full text-xs text-slate-500">
          {lastChange.closed ? "Closed" : "Reopened"} by {lastChange.by ?? "someone"} on {formatShortDay(lastChange.at)} at{" "}
          {formatTime(lastChange.at)}.
        </p>
      )}
      {undoState?.error && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {undoState.error}
        </p>
      )}
      {undoState?.ok && (
        <p role="status" className="basis-full text-sm text-emerald-800">
          {undoState.ok}
        </p>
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
