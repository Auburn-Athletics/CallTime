"use client";

import { useState } from "react";

/**
 * The show types that use a position, each with how many a game needs. Sent as
 * showTypeIds and count-{id}. Used by Add position and by a position's Edit (Jake, 2026-10-14).
 */
export function ShowTypePicks({
  showTypes,
  initial = [],
  legend,
  hint = "Optional. Check each show type and how many a game needs.",
}: {
  showTypes: { id: number; name: string }[];
  initial?: { showTypeId: number; count: number }[];
  legend: string;
  hint?: string;
}) {
  const [checked, setChecked] = useState(() => new Set(initial.map((u) => u.showTypeId)));
  const countOf = new Map(initial.map((u) => [u.showTypeId, u.count]));
  const toggle = (id: number) =>
    setChecked((c) => {
      const next = new Set(c);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  if (!showTypes.length) return null;
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      {hint && <p className="mb-2 text-xs text-slate-500">{hint}</p>}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {showTypes.map((t) => (
          <li key={t.id} className={`flex items-center gap-3 px-3 py-2 ${checked.has(t.id) ? "bg-brand-light/40" : ""}`}>
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="showTypeIds"
                value={t.id}
                checked={checked.has(t.id)}
                onChange={() => toggle(t.id)}
                className="h-4 w-4 accent-brand"
              />
              <span className="truncate">{t.name}</span>
            </label>
            {checked.has(t.id) && (
              <input
                type="number"
                name={`count-${t.id}`}
                min={1}
                max={30}
                defaultValue={countOf.get(t.id) ?? 1}
                className="w-14 rounded-md border border-slate-300 px-1 py-0.5 text-right text-sm"
                aria-label={`Number per ${t.name} game`}
              />
            )}
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
