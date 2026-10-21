"use client";

import { useActionState } from "react";
import type { WeeklyLimits } from "@/lib/settings";
import { saveWeeklyLimits } from "./actions";
import { employeeTypeList } from "@/lib/employee-types";

const KINDS = [
  { id: "student", label: "Students" },
  { id: "tes", label: "TES" },
  { id: "full_time", label: "Full-time" },
  { id: "psc", label: "PSC" },
] as const;

/** The department's employee types that work like this kind (Staff › Employee Types), else the kind's own name. */
const labelFor = (kind: string, fallback: string) =>
  employeeTypeList()
    .filter((t) => t.worksLike === kind)
    .map((t) => t.name)
    .join(", ") || fallback;

/** Admin settings › Weekly hour limits: one box per kind of employee. */
export function WeeklyLimitsForm({ limits }: { limits: WeeklyLimits }) {
  const [state, action, pending] = useActionState(saveWeeklyLimits, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        {KINDS.map((k) => (
          <label key={k.id} className="block text-sm">
            <span className="label">{labelFor(k.id, k.label)}</span>
            <span className="relative block">
              <input
                name={k.id}
                type="number"
                min={1}
                max={168}
                step={0.25}
                inputMode="decimal"
                defaultValue={limits[k.id] ?? ""}
                placeholder="No limit"
                className="input pr-20"
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-500">hrs/week</span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save limits"}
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
