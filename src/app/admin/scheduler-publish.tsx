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
        <legend className="label">Show types schedulers can publish</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {showTypes.map((t) => (
            <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
              <input type="checkbox" name="showTypeIds" value={t.id} defaultChecked={checked.includes(t.id)} className="h-4 w-4 accent-brand" />
              {t.name}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
        <input type="checkbox" name="hourlyOnly" defaultChecked={hourlyOnly} className="mt-0.5 h-4 w-4 accent-brand" />
        <span>
          <span className="font-medium">Office Hours</span>
          <span className="block text-slate-500">And any other position people clock in to any time, with no game.</span>
        </span>
      </label>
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
