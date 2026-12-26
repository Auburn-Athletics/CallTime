"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { releaseCandidates, releaseShift, takeBackShift, type ReleaseCandidate } from "@/app/actions";
import { Avatar } from "@/components/ui";
import { features } from "@/lib/features";
import { useActionDone } from "@/components/toaster";

/**
 * Under one of the person's upcoming shifts: release it to the coworkers they
 * pick from everyone who can work it, or take a released shift back before
 * anyone picks it up. `token` is set on a My schedule link page.
 */
export function ReleaseShift({
  shiftId,
  released,
  token,
  label,
  extra,
  closedHours,
}: {
  shiftId: number;
  released: boolean;
  token?: string;
  label?: string;
  /** Shown to the right of the Release Shift button, like Crew List. */
  extra?: React.ReactNode;
  /** Set when the shift starts inside the release window (Admin settings › Scheduling): its hours, shown instead of the button. */
  closedHours?: number;
}) {
  const [releaseState, release, releasing] = useActionState(releaseShift, null);
  const [backState, takeBack, takingBack] = useActionState(takeBackShift, null);
  // A toast and fresh lists once it's done, so nobody has to reload (Nov 27 list, Jake).
  useActionDone(releaseState);
  useActionDone(backState);
  const dialog = useRef<HTMLDialogElement>(null);
  const [people, setPeople] = useState<ReleaseCandidate[] | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [loading, startLoading] = useTransition();
  const state = released ? releaseState : (backState ?? releaseState);
  const hidden = (
    <>
      {token && <input type="hidden" name="token" value={token} />}
      <input type="hidden" name="shiftId" value={shiftId} />
    </>
  );
  const message = state?.error ? (
    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
      {state.error}
    </p>
  ) : state?.ok ? (
    <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
      {state.ok}
    </p>
  ) : null;

  if (released)
    return (
      <div className="mt-3">
        <form
          action={takeBack}
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900"
        >
          {hidden}
          <span>Released. It stays yours until someone picks it up.</span>
          <button className="btn-secondary btn-sm" disabled={takingBack}>
            {takingBack ? "Taking back…" : "Take it back"}
          </button>
        </form>
        {extra && <div className="mt-2 flex flex-wrap gap-2">{extra}</div>}
        {message}
      </div>
    );

  // With releases and pickups turned off (Admin settings › Scheduling, Jake 2026-11-01), only the other buttons show.
  if (!features().pickups) return extra ? <div className="mt-3 flex flex-wrap gap-2">{extra}</div> : null;

  // Too close to call time to release (Jake, 2026-11-26): say why instead of offering a button that would fail.
  if (closedHours)
    return (
      <div className="mt-3">
        {extra && <div className="flex flex-wrap gap-2">{extra}</div>}
        <p className="mt-2 text-xs text-slate-500">
          Within {closedHours} {closedHours === 1 ? "hour" : "hours"} of call time, shifts can&rsquo;t be released. Talk to your supervisor.
        </p>
      </div>
    );

  const open = () => {
    setPeople(null);
    setLoadError(undefined);
    setChecked(new Set());
    dialog.current?.showModal();
    startLoading(async () => {
      const found = await releaseCandidates(shiftId, token);
      setLoadError(found.error);
      setPeople(found.people ?? []);
    });
  };
  const allChecked = !!people?.length && checked.size === people.length;
  const toggle = (id: number) =>
    setChecked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="mt-3">
      <div className="shift-actions flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
          onClick={open}
          disabled={releasing}
        >
          {releasing ? "Releasing…" : "Release Shift"}
        </button>
        {extra}
      </div>
      {message}

      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Release Shift"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(32rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <form
          action={(form) => {
            release(form);
            dialog.current?.close();
          }}
          className="p-4 sm:p-6 text-sm"
        >
          {hidden}
          <h2 className="text-lg font-semibold">Release Shift</h2>
          {label && <p className="text-slate-500">{label}</p>}
          <label className="mt-4 block">
            <span className="label">Reason for Releasing</span>
            <input name="note" required maxLength={500} className="input" placeholder="Like: class exam that night" />
          </label>

          <fieldset className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <legend className="label mb-0">Send To</legend>
              {!!people?.length && (
                <label className="flex items-center gap-2 font-medium text-violet-800">
                  <input
                    type="checkbox"
                    className="size-4 accent-violet-600"
                    checked={allChecked}
                    onChange={() => setChecked(allChecked ? new Set() : new Set(people.map((p) => p.id)))}
                  />
                  Select All
                </label>
              )}
            </div>
            {loading || !people ? (
              <p className="mt-2 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Finding who can work it…</p>
            ) : loadError ? (
              <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
                {loadError}
              </p>
            ) : people.length ? (
              <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {people.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        name="sendTo"
                        value={p.id}
                        className="size-4 accent-violet-600"
                        checked={checked.has(p.id)}
                        onChange={() => toggle(p.id)}
                      />
                      <Avatar person={p} size={32} />
                      <span className="flex-1 font-medium">
                        {p.firstName} {p.lastName}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
                No one qualified is free for this shift right now. You can still release it, and let your scheduler know.
              </p>
            )}
          </fieldset>

          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn-primary" disabled={!people || !!loadError || (people.length > 0 && checked.size === 0)}>
              {people?.length && checked.size ? `Send to ${checked.size === 1 ? "1 Person" : `${checked.size} People`}` : "Release Shift"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
