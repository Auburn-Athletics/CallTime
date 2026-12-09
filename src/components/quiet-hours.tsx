"use client";

import { useActionState, useState } from "react";
import { saveQuietHours } from "@/app/notification-actions";
import { quietDefault } from "@/lib/quiet-hours";
import { formatTime } from "@/lib/time";

/** Profile › Notifications › Quiet Hours (Jake, 2026-11-17). */
export function QuietHoursForm({ from, to }: { from: string | null; to: string | null }) {
  const [state, action, pending] = useActionState(saveQuietHours, null);
  const [on, setOn] = useState(!!(from && to));
  const label = (hm: string) => formatTime(`2026-01-01 ${hm}:00`);
  return (
    <form action={action} className="mt-4 border-t border-slate-100 pt-4 text-sm">
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" name="on" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-5 w-5" />
        Quiet Hours
      </label>
      <p className="mt-1 text-slate-500">
        No push notifications overnight. Shift reminders still come through, and anything else is emailed to you instead.
      </p>
      {on && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label>
            <span className="label">From</span>
            <input type="time" name="from" defaultValue={from ?? quietDefault().from} required className="input" />
          </label>
          <label>
            <span className="label">To</span>
            <input type="time" name="to" defaultValue={to ?? quietDefault().to} required className="input" />
          </label>
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {from && to && !state && (
          <span className="text-slate-500">
            On: {label(from)} to {label(to)}
          </span>
        )}
        {state?.error && (
          <span className="text-red-700" role="alert">
            {state.error}
          </span>
        )}
        {state?.ok && (
          <span className="text-emerald-700" role="status">
            {state.ok}
          </span>
        )}
      </div>
    </form>
  );
}
