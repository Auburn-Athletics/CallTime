"use client";

import { useActionState, useState } from "react";
import { releaseShift, takeBackShift } from "@/app/actions";

/**
 * Under one of the person's upcoming shifts: release it to coworkers who can
 * work it, or take a released shift back before anyone picks it up.
 * `token` is set on a My schedule link page.
 */
export function ReleaseShift({ shiftId, released, token }: { shiftId: number; released: boolean; token?: string }) {
  const [releaseState, release, releasing] = useActionState(releaseShift, null);
  const [backState, takeBack, takingBack] = useActionState(takeBackShift, null);
  const [open, setOpen] = useState(false);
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
          <button className="btn-secondary px-3 py-1 text-xs" disabled={takingBack}>
            {takingBack ? "Taking back…" : "Take it back"}
          </button>
        </form>
        {message}
      </div>
    );

  return (
    <div className="mt-3">
      {open ? (
        <form
          action={(form) => {
            release(form);
            setOpen(false);
          }}
          className="rounded-lg border border-slate-200 p-3 text-sm"
        >
          {hidden}
          <p className="text-slate-600">
            Can&apos;t work it? Coworkers who are qualified, free for the whole shift, and under their weekly hours are notified. It stays yours until
            one of them picks it up and an administrator approves.
          </p>
          <label className="mt-2 block">
            <span className="label">Reason for releasing</span>
            <input name="note" required maxLength={500} className="input" placeholder="Like: class exam that night" />
          </label>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button className="btn-primary">Release shift</button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="rounded-lg bg-violet-100 px-3 py-1.5 text-sm font-medium text-violet-800 ring-1 ring-violet-200 hover:bg-violet-200"
          onClick={() => setOpen(true)}
          disabled={releasing}
        >
          {releasing ? "Releasing…" : "Release shift"}
        </button>
      )}
      {message}
    </div>
  );
}
