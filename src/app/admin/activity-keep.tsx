"use client";

import { useActionState } from "react";
import { saveAuditKeep } from "@/app/admin/actions";
import { LOG_KEEP_CHOICES } from "@/lib/settings-choices";

/** Admin settings › Activity: how long the log keeps entries (Dec 4 2026, Jake: the administrator decides). */
export function ActivityKeepForm({ days }: { days: number | null }) {
  const [state, action, pending] = useActionState(saveAuditKeep, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2 text-sm">
      <label>
        <span className="label">Keep the activity log for</span>
        <select name="days" defaultValue={String(days ?? "all")} className="input w-44">
          {LOG_KEEP_CHOICES.map((c) => (
            <option key={String(c.days)} value={String(c.days ?? "all")}>
              {c.label}
            </option>
          ))}
        </select>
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
