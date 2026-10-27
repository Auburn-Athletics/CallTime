"use client";

import { useActionState } from "react";
import { setHourLimit } from "@/app/actions";

const HOUR_LIMIT_CHOICES = Array.from({ length: 30 }, (_, i) => i);

/** The weekly hour limit drop-down on an employee's profile (administrators). Saves as soon as it changes. */
export function HourLimitPicker({ personId, own, fallback }: { personId: number; own: number | null; fallback: number | null }) {
  const [state, action, pending] = useActionState(setHourLimit, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="personId" value={personId} />
      <select
        key={own ?? ""}
        name="limit"
        defaultValue={own ?? ""}
        aria-label="Weekly hour limit"
        className="input w-auto"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        disabled={pending}
      >
        <option value="">Department default ({fallback == null ? "no limit" : `${fallback} hrs`})</option>
        {HOUR_LIMIT_CHOICES.map((h) => (
          <option key={h} value={h}>
            {h} {h === 1 ? "hr" : "hrs"} a week
          </option>
        ))}
      </select>
      {pending ? (
        <span className="text-sm text-slate-500">Saving…</span>
      ) : state?.ok ? (
        <span className="text-sm text-emerald-700" role="status">
          {state.ok}
        </span>
      ) : state?.error ? (
        <span className="text-sm text-red-700" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
