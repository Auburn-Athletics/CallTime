"use client";

import { useState } from "react";

/**
 * Crew List and Matchup Preview behind one "More" button under a shift, so each shift shows fewer
 * choices (walkthrough, 2026-11-13). Shift Details sits beside it, one tap away (review, 2026-11-26).
 * Once opened they stay, since each one opens its own pop-up.
 */
export function ShiftMore({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return <>{children}</>;
  return (
    <button
      type="button"
      aria-expanded={false}
      onClick={() => setOpen(true)}
      className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
    >
      More ▾
    </button>
  );
}
