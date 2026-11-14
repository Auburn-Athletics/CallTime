"use client";

import { useEffect, useRef } from "react";

/**
 * A table that starts open on a computer and folded on a phone (walkthrough, 2026-11-13), so Pay Period
 * opens on the fix list and the totals instead of 6,000 pixels of table.
 */
export function FoldOnPhone({ summary, className, children }: { summary: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (ref.current && window.matchMedia("(max-width: 639px)").matches) ref.current.open = false;
  }, []);
  return (
    <details ref={ref} open className={`group ${className ?? ""}`}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 py-3 font-semibold hover:bg-slate-50">
        {summary}
        <span className="text-sm text-slate-400 group-open:rotate-90" aria-hidden>
          ›
        </span>
      </summary>
      <div className="border-t border-slate-100">{children}</div>
    </details>
  );
}
