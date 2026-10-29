"use client";

import { useActionState, useState } from "react";
import { saveSport } from "./sport-actions";

type Pos = { id: number; name: string };
type Picked = { positionId: number; count: number }[];

/**
 * One sport on a show type (Jake, 2026-10-29): its name and the positions a game of that sport needs,
 * with how many. A new sport starts with the show type's own positions checked.
 */
export function SportEditor({
  showTypeId,
  sport,
  start,
  positions,
  onSaved,
}: {
  showTypeId: number;
  sport?: { id: number; name: string };
  start: Picked;
  positions: Pos[];
  onSaved?: () => void;
}) {
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof saveSport>> | null, form: FormData) => {
    const r = await saveSport(prev, form);
    if (r.ok) onSaved?.();
    return r;
  }, null);
  const [on, setOn] = useState(() => new Set(start.map((p) => p.positionId)));
  const countOf = new Map(start.map((p) => [p.positionId, p.count]));
  // The checked ones first, then the rest, each in position order.
  const listed = [...positions.filter((p) => on.has(p.id) && countOf.has(p.id)), ...positions.filter((p) => !(on.has(p.id) && countOf.has(p.id)))];
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="showTypeId" value={showTypeId} />
      {sport && <input type="hidden" name="sportId" value={sport.id} />}
      <label className="block max-w-xs">
        <span className="label">Sport</span>
        <input name="name" required maxLength={40} defaultValue={sport?.name ?? ""} placeholder="Volleyball" className="input" />
      </label>
      <fieldset>
        <legend className="label">Positions a game needs</legend>
        <ul className="grid max-h-80 gap-1.5 overflow-y-auto sm:grid-cols-2">
          {listed.map((p) => (
            <li
              key={p.id}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm ${on.has(p.id) ? "border-brand bg-brand-light" : "border-slate-200 text-slate-500"}`}
            >
              <label className="flex flex-1 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  name={`pos-${p.id}`}
                  checked={on.has(p.id)}
                  onChange={(e) =>
                    setOn((s) => {
                      const next = new Set(s);
                      if (e.target.checked) next.add(p.id);
                      else next.delete(p.id);
                      return next;
                    })
                  }
                  className="accent-brand"
                />
                {p.name}
              </label>
              <input
                type="number"
                name={`count-${p.id}`}
                min={1}
                max={30}
                defaultValue={countOf.get(p.id) ?? 1}
                disabled={!on.has(p.id)}
                aria-label={`How many ${p.name}`}
                className="w-14 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-right text-sm text-slate-900 disabled:opacity-40"
              />
            </li>
          ))}
        </ul>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? "Saving…" : sport ? "Save Sport" : "Add Sport"}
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
      </div>
    </form>
  );
}
