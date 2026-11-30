"use client";

import { useActionState, useState } from "react";
import { MAX_LEVELS, type ShowLevels } from "@/lib/show-levels";
import { saveShowLevels } from "./level-actions";

type Pos = { id: number; name: string };

/**
 * Show Levels on one show type (Jake, 2026-11-26): for each level, the positions it takes away from the crew, and
 * the level new games start at. New Game asks for the level, and a game's level can be changed on the game.
 */
export function LevelEditor({
  showTypeId,
  showTypeName,
  start,
  positions,
}: {
  showTypeId: number;
  showTypeName: string;
  start: ShowLevels | null;
  positions: Pos[];
}) {
  const [state, action, pending] = useActionState(saveShowLevels, null);
  const [open, setOpen] = useState(!!start);
  const [levels, setLevels] = useState<number[][]>(() => start?.levels.map((l) => [...l]) ?? [[], [], []]);
  const [defaultLevel, setDefaultLevel] = useState(start?.defaultLevel ?? 3);
  const toggle = (i: number, pid: number, on: boolean) =>
    setLevels((ls) => ls.map((l, j) => (j !== i ? l : on ? [...l, pid] : l.filter((x) => x !== pid))));

  if (!open)
    return (
      <div className="text-sm">
        <p className="mb-2 text-xs text-slate-500">
          Add levels when {showTypeName} crews get smaller for some games. Each level takes positions away, and New Game asks which level.
        </p>
        <button type="button" onClick={() => setOpen(true)} className="font-medium text-brand hover:underline">
          + Add Show Levels
        </button>
      </div>
    );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="showTypeId" value={showTypeId} />
      <input type="hidden" name="count" value={levels.length} />
      <p className="text-xs text-slate-500">
        Check the positions each level takes away. New {showTypeName} games ask which level, and those positions start unchecked. A game&apos;s level
        can be changed on the game.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="py-1 pr-3 font-medium">Position</th>
              {levels.map((_, i) => (
                <th key={i} className="px-2 py-1 text-center font-medium whitespace-nowrap">
                  Level {i + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {positions.map((p) => (
              <tr key={p.id}>
                <td className="py-1.5 pr-3">{p.name}</td>
                {levels.map((l, i) => (
                  <td key={i} className="px-2 py-1.5 text-center">
                    <input
                      type="checkbox"
                      name={`take-${i + 1}-${p.id}`}
                      checked={l.includes(p.id)}
                      onChange={(e) => toggle(i, p.id, e.target.checked)}
                      className="h-4 w-4 accent-brand"
                      aria-label={`Level ${i + 1} takes away ${p.name}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {levels.length < MAX_LEVELS && (
          <button type="button" onClick={() => setLevels((ls) => [...ls, []])} className="font-medium text-brand hover:underline">
            + Add Level
          </button>
        )}
        {levels.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setLevels((ls) => ls.slice(0, -1));
              setDefaultLevel((d) => Math.min(d, levels.length - 1));
            }}
            className="font-medium text-slate-500 hover:text-red-700"
          >
            Remove Level {levels.length}
          </button>
        )}
        <label className="flex items-center gap-2">
          <span className="text-slate-600">New games start at</span>
          <select
            name="defaultLevel"
            value={Math.min(defaultLevel, levels.length)}
            onChange={(e) => setDefaultLevel(Number(e.target.value))}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {levels.map((_, i) => (
              <option key={i} value={i + 1}>
                Level {i + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary btn-sm" disabled={pending}>
          {pending ? "Saving…" : "Save Levels"}
        </button>
        {start && (
          <button name="off" value="1" className="btn-secondary btn-sm" disabled={pending}>
            Turn Off Levels
          </button>
        )}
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
