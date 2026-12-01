"use client";

import { useActionState } from "react";
import { useActionDone } from "@/components/toaster";
import { copyAvailabilityWeek } from "@/app/actions";

/** Copy This Week (Jake, 2026-11-26): repeat this week's one-off times on each later week of the month. */
export function CopyWeek({
  weekStart,
  through,
  throughLabel,
  count,
  personId,
  token,
}: {
  weekStart: string;
  through: string;
  throughLabel: string;
  count: number;
  personId: number;
  token?: string;
}) {
  const [state, action, pending] = useActionState(copyAvailabilityWeek, null);
  useActionDone(state);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      {token ? <input type="hidden" name="token" value={token} /> : <input type="hidden" name="personId" value={personId} />}
      <input type="hidden" name="weekStart" value={weekStart} />
      <input type="hidden" name="through" value={through} />
      <button type="submit" className="btn-secondary" disabled={pending || !count} title={count ? undefined : "Add a time this week first"}>
        {pending ? "Copying…" : `Copy This Week Through ${throughLabel}`}
      </button>
      <span role="status" className={`text-sm ${state?.error ? "text-red-700" : "text-emerald-700"}`}>
        {state?.error ?? state?.ok}
      </span>
      {!count && !state && <span className="text-sm text-slate-500">Add a time this week, then copy it to the rest of the month.</span>}
    </form>
  );
}
