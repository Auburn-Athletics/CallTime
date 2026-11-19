"use client";

import { useRef, useState, useTransition } from "react";
import { crewList, type CrewListResult } from "@/app/actions";
import { Avatar, XIcon } from "@/components/ui";
import { formatTime } from "@/lib/time";

/**
 * Crew List, beside Release Shift on an employee's upcoming shifts (Jake,
 * 2026-10-16): opens a box with everyone on the published crew for that game,
 * by position. `token` is set on a My schedule link page.
 */
export function CrewList({ shiftId, token, label }: { shiftId: number; token?: string; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<CrewListResult | null>(null);
  const [loading, startLoading] = useTransition();
  const open = () => {
    setResult(null);
    dialog.current?.showModal();
    startLoading(async () => setResult(await crewList(shiftId, token)));
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Crew List
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Crew List"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(32rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="p-5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Crew List</h2>
              {label && <p className="text-slate-500">{label}</p>}
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <XIcon />
            </button>
          </div>
          {loading || !result ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Loading the crew…</p>
          ) : result.error ? (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {result.error}
            </p>
          ) : (
            result.crews?.map((crew, i) => (
              <section key={i} className="mt-4">
                {crew.label && <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase">{crew.label}</h3>}
                {crew.members.length ? (
                  <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                    {crew.members.map((m, j) => (
                      <li key={j} className={`flex items-center gap-3 px-3 py-2 ${m.you ? "bg-brand-light" : ""}`}>
                        <Avatar person={m} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">
                            {m.firstName} {m.lastName}
                            {m.you && <span className="ml-1.5 text-xs font-normal text-slate-500">(you)</span>}
                          </span>
                          <span className="block text-xs text-slate-500">{m.positionName}</span>
                        </span>
                        <span className="text-xs whitespace-nowrap text-slate-500 time">
                          {formatTime(m.startsAt)} – {formatTime(m.endsAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-500">No one else is on this crew yet.</p>
                )}
                {crew.open > 0 && (
                  <p className="mt-1.5 text-xs text-slate-500">
                    {crew.open} {crew.open === 1 ? "spot is" : "spots are"} still open.
                  </p>
                )}
              </section>
            ))
          )}
        </div>
      </dialog>
    </>
  );
}
