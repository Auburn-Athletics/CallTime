"use client";

import { useActionState } from "react";
import { saveMatchupSchool } from "./actions";

/** Admin settings › Integration › Matchup Preview: the school the previews are for (Jake, 2026-10-26). */
export function MatchupSchoolForm({ current }: { current: string }) {
  const [state, action, saving] = useActionState(saveMatchupSchool, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <label className="block min-w-48 flex-1 text-sm">
        <span className="mb-1 block font-medium">Your School</span>
        <input key={current} name="school" defaultValue={current} className="input w-full" placeholder="Your school" />
      </label>
      <button className="btn-primary" disabled={saving}>
        {saving ? "Checking…" : "Save"}
      </button>
      {state?.error && (
        <p className="w-full text-sm text-red-700" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && <p className="w-full text-sm text-emerald-700">{state.ok}</p>}
    </form>
  );
}
