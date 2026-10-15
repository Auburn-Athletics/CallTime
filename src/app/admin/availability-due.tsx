"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveAvailabilityDue } from "./actions";

/** Admin settings › Scheduling › Availability Due Date (Jake, 2026-10-15). */
export function AvailabilityDueForm({ day }: { day: string | null }) {
  const [state, action, pending] = useActionState(saveAvailabilityDue, null);
  const [value, setValue] = useState(day ?? "");
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-sm">
          <span className="label">Due date</span>
          <input type="date" name="day" value={value} onChange={(e) => setValue(e.target.value)} className="input w-auto" />
        </label>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save due date"}
        </button>
        {day && (
          <button name="clear" value="1" onClick={() => setValue("")} className="btn-secondary" disabled={pending}>
            Clear
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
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
        {day && (
          <Link href="/reports?report=late" className="font-medium text-brand hover:underline">
            See the Late Availability report
          </Link>
        )}
      </div>
    </form>
  );
}
