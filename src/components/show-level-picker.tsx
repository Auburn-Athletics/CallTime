"use client";

import { useState, useTransition } from "react";
import { setShowLevel } from "@/app/actions";

/**
 * A crew's Show Level on the game page (Jake, 2026-11-26). Changing it takes away the positions the new level
 * leaves off and puts back the ones it keeps. Someone on a spot that would come off has to be unassigned first.
 */
export function ShowLevelPicker({
  eventId,
  level,
  levels,
  canChange,
}: {
  eventId: number;
  level: number | null;
  /** What each level takes away, Level 1 first. */
  levels: string[][];
  canChange: boolean;
}) {
  const [pick, setPick] = useState<number>(level ?? levels.length);
  const [saving, startSaving] = useTransition();
  const [result, setResult] = useState<{ error?: string; ok?: string } | null>(null);
  const takes = (n: number) => (levels[n - 1]?.length ? `takes away ${levels[n - 1].join(", ")}` : "keeps every position");
  if (!canChange)
    return level ? (
      <p className="text-sm text-slate-600">
        Level {level} <span className="text-xs text-slate-500">({takes(level)})</span>
      </p>
    ) : null;
  return (
    <div className="text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="text-slate-600">Show level</span>
          <select
            value={pick}
            onChange={(e) => {
              setPick(Number(e.target.value));
              setResult(null);
            }}
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
          >
            {levels.map((_, i) => (
              <option key={i + 1} value={i + 1}>
                Level {i + 1}
              </option>
            ))}
          </select>
        </label>
        {pick !== level && (
          <button
            type="button"
            disabled={saving}
            className="btn-secondary btn-sm"
            onClick={() => startSaving(async () => setResult(await setShowLevel(eventId, pick)))}
          >
            {saving ? "Changing…" : "Change Level"}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Level {pick} {takes(pick)}.{pick !== level && " Changing it takes those positions off this game and puts back the ones it keeps."}
      </p>
      {result?.error && (
        <p className="mt-1 text-sm text-red-700" role="alert">
          {result.error}
        </p>
      )}
      {result?.ok && (
        <p className="mt-1 text-sm text-emerald-700" role="status">
          {result.ok}
        </p>
      )}
    </div>
  );
}
