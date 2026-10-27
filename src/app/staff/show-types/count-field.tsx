"use client";

import { setShowTypePositionCount } from "@/app/actions";

/** How many of a position a new game starts with; saves as soon as it changes. */
export function CountField({ showTypeId, positionId, count, label }: { showTypeId: number; positionId: number; count: number; label: string }) {
  return (
    <form action={setShowTypePositionCount} className="flex items-center gap-1.5 text-xs text-slate-500">
      <input type="hidden" name="showTypeId" value={showTypeId} />
      <input type="hidden" name="positionId" value={positionId} />
      <input
        type="number"
        name="count"
        min={1}
        max={30}
        defaultValue={count}
        onChange={(e) => e.target.value && e.target.form?.requestSubmit()}
        className="w-14 rounded-md border border-slate-300 px-1 py-0.5 text-right text-sm text-slate-900"
        aria-label={label}
      />
      <span>per game</span>
    </form>
  );
}
