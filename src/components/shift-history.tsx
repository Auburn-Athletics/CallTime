"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { loadShiftHistory, type HistoryEntry } from "@/app/schedule/picker-actions";
import { formatShortDay, formatTime } from "@/lib/time";

/**
 * The ⋯ menu in the top right of the crew picker, with Shift History (Jake,
 * 2026-10-16): when the shift was created, who was added or taken off, when it
 * was published and seen, released and picked up, oldest first.
 */
export function ShiftMenu({ eventId, positionId, label }: { eventId: number; positionId: number; label: string }) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ error?: string; entries?: HistoryEntry[] } | null>(null);
  const [loading, start] = useTransition();
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);
  const openHistory = () => {
    setMenu(false);
    setResult(null);
    dialog.current?.showModal();
    start(async () => setResult(await loadShiftHistory(eventId, positionId)));
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setMenu(!menu)}
        aria-label="More shift options"
        aria-haspopup="menu"
        aria-expanded={menu}
        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden>
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>
      {menu && (
        <div role="menu" className="absolute top-full right-0 z-10 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg">
          <button type="button" role="menuitem" onClick={openHistory} className="block w-full px-4 py-2 text-left hover:bg-slate-50">
            Shift History
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-label="Shift History"
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === dialog.current) dialog.current?.close();
        }}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-2xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="p-5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Shift History</h2>
              <p className="text-slate-500">{label}</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          {loading || !result ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Loading the history…</p>
          ) : result.error ? (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {result.error}
            </p>
          ) : !result.entries?.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Nothing has happened to this shift yet.</p>
          ) : (
            <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
              {result.entries.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[1.3rem] h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" aria-hidden />
                  <p className="text-xs text-slate-500 tabular-nums">
                    {e.at ? `${formatShortDay(e.at)}, ${formatTime(e.at)}` : "Before history began"}
                  </p>
                  <p className="font-medium">{e.text}</p>
                  {e.note && <p className="text-slate-600">&ldquo;{e.note}&rdquo;</p>}
                  {e.by && <p className="text-xs text-slate-500">by {e.by}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </dialog>
    </div>
  );
}
