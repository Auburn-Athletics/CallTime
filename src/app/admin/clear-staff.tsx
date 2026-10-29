"use client";

import { useActionState } from "react";
import { clearStaff } from "@/app/actions";

/** Admin settings › Your Data › Clear Staff (Jake, 2026-10-29): take test staff off before real sign-ups. */
export function ClearStaffForm({ others }: { others: number }) {
  const [state, action, pending] = useActionState(clearStaff, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="block">
        <span className="label">Type DELETE to confirm</span>
        <input name="confirm" autoComplete="off" className="input w-40" aria-describedby="clear-staff-note" />
      </label>
      <button className="btn-danger" disabled={pending || others === 0}>
        {pending ? "Deleting…" : `Delete ${others} ${others === 1 ? "Person" : "People"}`}
      </button>
      {state?.ok ? (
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
