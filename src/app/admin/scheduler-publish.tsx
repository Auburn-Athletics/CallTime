"use client";

import { useActionState } from "react";
import { saveSchedulerPublish } from "./actions";

/** Admin settings › Scheduling › Scheduler Publishing (Jake, 2026-10-21). */
export function SchedulerPublishForm({
  showTypes,
  checked,
  hourlyOnly,
}: {
  showTypes: { id: number; name: string }[];
  checked: number[];
  hourlyOnly: boolean;
}) {
  const [state, action, pending] = useActionState(saveSchedulerPublish, null);
  return (
    <form action={action} className="space-y-4">
      <fieldset>
        <legend className="label">Training show types schedulers can publish</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {!showTypes.length && (
            <p className="text-sm text-slate-500">No training show types yet. A show type with &ldquo;train&rdquo; in its name counts.</p>
          )}
          {showTypes.map((t) => (
            <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
              <input type="checkbox" name="showTypeIds" value={t.id} defaultChecked={checked.includes(t.id)} className="h-4 w-4 accent-brand" />
              {t.name}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Office Hours is no longer a scheduler choice (Nov 27 list, Jake); kept off so saving doesn't turn it back on. */}
      {hourlyOnly && <input type="hidden" name="hourlyOnly" value="" />}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {state?.ok && (
          <span className="text-sm text-emerald-700" role="status">
            {state.ok}
          </span>
        )}
        {state?.error && (
          <span className="text-sm text-red-700" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
