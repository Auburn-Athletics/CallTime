"use client";

import { useActionState, useState } from "react";
import type { LimitOffRange, WeeklyLimits } from "@/lib/settings";
import { saveLimitOffDates, saveWeeklyLimits } from "./actions";
import { useActionDone } from "@/components/toaster";
import { formatShortDay } from "@/lib/time";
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
      <p className="text-xs text-slate-500">Hours from 1 to 168 a week, in quarter hours. Leave a box blank for no limit.</p>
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

/** Admin settings › Weekly hour limits: stretches of dates when limits aren't enforced, like breaks (Nov 30 list, Jake). */
export function LimitOffDatesForm({ ranges }: { ranges: LimitOffRange[] }) {
  const [state, action, pending] = useActionState(saveLimitOffDates, null);
  useActionDone(state, { refresh: false });
  const [rows, setRows] = useState<LimitOffRange[]>(ranges);
  const set = (i: number, patch: Partial<LimitOffRange>) => setRows((r) => r.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  return (
    <form action={action} className="space-y-3">
      <h3 className="text-sm font-semibold">Dates Without Limits</h3>
      <p className="text-sm text-slate-600">
        Limits aren&rsquo;t enforced on these days, such as breaks when school isn&rsquo;t in session. Picking a crew, swaps and pick-ups all follow
        it.
      </p>
      {rows.length === 0 && <p className="text-sm text-slate-500">None. Limits are enforced every day.</p>}
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              <span className="label">First day</span>
              <input type="date" name="from" className="input" value={r.from} onChange={(e) => set(i, { from: e.target.value })} required />
            </label>
            <label className="text-sm">
              <span className="label">Last day</span>
              <input type="date" name="to" className="input" value={r.to} min={r.from} onChange={(e) => set(i, { to: e.target.value })} required />
            </label>
            <label className="min-w-40 flex-1 text-sm">
              <span className="label">Note (optional)</span>
              <input
                name="note"
                className="input"
                maxLength={80}
                placeholder="Winter break"
                value={r.note ?? ""}
                onChange={(e) => set(i, { note: e.target.value })}
              />
            </label>
            <button type="button" className="btn-secondary btn-sm" onClick={() => setRows((x) => x.filter((_, n) => n !== i))}>
              Remove
            </button>
            {r.from && r.to && <span className="sr-only">{`${formatShortDay(`${r.from} 00:00:00`)} to ${formatShortDay(`${r.to} 00:00:00`)}`}</span>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-secondary" onClick={() => setRows((r) => [...r, { from: "", to: "" }])}>
          Add Dates
        </button>
        <button className="btn-primary" disabled={pending} data-pending={pending}>
          {pending ? "Saving…" : "Save Dates"}
        </button>
        {state?.error && (
          <span className="text-sm text-red-700" role="alert">
            {state.error}
          </span>
        )}
      </div>
    </form>
  );
}
