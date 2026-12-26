"use client";

import { useRef, useState, useTransition } from "react";
import { assignReplacement, findReplacements, type Replacement } from "@/app/actions";
import { Avatar } from "@/components/ui";

const hours = (n: number) => `${+n.toFixed(2)}`;

/**
 * Game Day Board (Administrators and Full-Time Staff): lists only the people who could cover this shift, meaning free
 * for the whole window, with weekly hours left, and approved for the position and show type. The list is built on the
 * server (findReplacements), which does its own permission check.
 */
export function ReplacementFinder({ shiftId, label, canAssign }: { shiftId: number; label: string; canAssign: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [people, setPeople] = useState<Replacement[] | null>(null);
  const [error, setError] = useState<string>();
  const [loading, start] = useTransition();
  const [assigning, startAssign] = useTransition();
  const [result, setResult] = useState<{ error?: string; ok?: string }>();

  const open = () => {
    setPeople(null);
    setError(undefined);
    setResult(undefined);
    dialog.current?.showModal();
    start(async () => {
      const found = await findReplacements(shiftId);
      setError(found.error);
      setPeople(found.people ?? []);
    });
  };

  const assign = (personId: number) =>
    startAssign(async () => {
      const done = await assignReplacement(shiftId, personId);
      setResult(done);
      if (done.ok) dialog.current?.close();
    });

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="min-h-9 rounded-md border border-white/25 px-2 text-xs font-semibold text-white hover:bg-white/10"
      >
        Find Replacement
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Replacement Finder"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(30rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6 text-sm">
          <h2 className="text-lg font-semibold">Replacement Finder</h2>
          <p className="text-slate-500">{label}</p>
          <p className="mt-1 text-xs text-slate-500">Free for the whole shift, hours left this week, and approved for this position and show type.</p>
          {loading || (people === null && !error) ? (
            <p className="mt-4 text-slate-500" role="status">
              Looking…
            </p>
          ) : error ? (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {error}
            </p>
          ) : people?.length ? (
            <ul className="mt-4 divide-y divide-slate-100">
              {people.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2">
                  <Avatar person={p} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">
                      {p.firstName} {p.lastName}
                    </span>
                    <span className="block text-xs text-slate-500">
                      {p.hoursLeft == null ? "No weekly limit" : `${hours(p.hoursLeft)} h left this week`} · {hours(p.weekHours)} h scheduled
                    </span>
                  </span>
                  {p.phone && (
                    <a
                      href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}
                      className="inline-flex min-h-9 items-center rounded-md border border-slate-300 px-2 text-xs font-semibold hover:bg-slate-50"
                    >
                      Call {p.phone}
                    </a>
                  )}
                  {canAssign && (
                    <button type="button" className="btn-primary min-h-9" disabled={assigning} onClick={() => assign(p.id)}>
                      {assigning ? "Assigning…" : "Assign"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-slate-600">Nobody is free, qualified and under their weekly hours for this shift.</p>
          )}
          {result?.error && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {result.error}
            </p>
          )}
          <div className="mt-6 flex justify-end">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
