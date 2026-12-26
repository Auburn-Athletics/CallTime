"use client";

import { useRef } from "react";
import type { ShiftDetails as Details } from "@/lib/shift-details";
import { XIcon } from "@/components/ui";

/**
 * Shift Details, beside Matchup Preview on an employee's upcoming shifts (Jake, 2026-10-30): where to start,
 * whether the event needs a pass, and the dress code, from Admin settings › Shift Details.
 */
export function ShiftDetails({ details, label }: { details: Details; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rows: [string, React.ReactNode][] = [];
  if (details.startAt) rows.push(["Where to Start", details.startAt]);
  if (details.pass || details.passNote)
    rows.push([
      "Pass Required",
      <>
        {details.pass === "yes" ? (
          <span className="font-semibold text-red-700">Yes, bring your pass</span>
        ) : details.pass === "no" ? (
          <span className="font-semibold text-emerald-700">No pass needed</span>
        ) : null}
        {details.passNote && <span className={details.pass ? "mt-0.5 block text-slate-600" : ""}>{details.passNote}</span>}
      </>,
    ]);
  if (details.dressCode) rows.push(["Dress Code", details.dressCode]);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="tap rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Shift Details
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Shift Details"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(40rem,calc(100dvh-2rem))] w-[min(28rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Shift Details</h2>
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
          <dl className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
            {rows.map(([title, body]) => (
              <div key={title} className="px-3 py-3">
                <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</dt>
                <dd className="mt-0.5 whitespace-pre-line text-slate-900">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </dialog>
    </>
  );
}
