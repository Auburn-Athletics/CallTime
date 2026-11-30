"use client";

import { useEffect, useId, useRef, useState } from "react";
import { deletePunch } from "@/app/actions";
import { PunchForm } from "./punch-form";

/**
 * Fix on a clock-in (Nov 27 list, Jake): a real button, so it's easy to see and screen readers call it one, that opens
 * the times to correct. Escape or a click outside closes it.
 */
export function FixButton({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const panel = useId();
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={box} className="relative inline-block text-left">
      <button
        type="button"
        className="btn-secondary btn-sm"
        aria-expanded={open}
        aria-controls={panel}
        aria-label={`Fix ${label}`}
        onClick={() => setOpen((o) => !o)}
      >
        Fix
      </button>
      <div
        id={panel}
        hidden={!open}
        className="absolute right-0 z-20 mt-1 w-72 space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-left whitespace-normal shadow-lg"
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Delete clock-in, set apart from Save at the bottom of Fix (Nov 27 list, Jake), and asking first in place.
 */
export function DeleteClockIn({ punchId }: { punchId: number }) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="border-t border-slate-200 pt-3">
      {asking ? (
        <PunchForm action={deletePunch} className="space-y-2">
          <input type="hidden" name="punchId" value={punchId} />
          <p className="text-xs font-medium text-red-800">Delete this clock-in? Its hours come off the time sheet and payroll.</p>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary btn-sm flex-1" onClick={() => setAsking(false)}>
              Keep It
            </button>
            <button className="btn-danger btn-sm flex-1">Delete</button>
          </div>
        </PunchForm>
      ) : (
        <button type="button" className="text-xs font-medium text-red-700 hover:underline" onClick={() => setAsking(true)}>
          Delete clock-in…
        </button>
      )}
    </div>
  );
}
