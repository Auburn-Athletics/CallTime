"use client";

import { useActionState, useRef, useState } from "react";
import { requestClockOutFix } from "@/app/actions";
import { useActionDone } from "@/components/toaster";
import { formatShortDay, formatTime } from "@/lib/time";
import type { MyPunch } from "@/lib/data/corrections";

/** "2026-12-21 16:30:00" as the value a datetime-local box takes. */
const boxValue = (local: string) => local.slice(0, 16).replace(" ", "T");

/**
 * Forgot to Clock Out (walkthrough build, 2026-12-21): under the time clock, a button that asks an administrator to
 * set the clock-out time on one of the person's own clock-ins from the last two weeks.
 */
export function ForgotClockOut({ punches, now }: { punches: MyPunch[]; now: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [punchId, setPunchId] = useState<number | "">(punches[0]?.id ?? "");
  const [state, send, pending] = useActionState(requestClockOutFix, null);
  useActionDone(state, { onOk: () => dialog.current?.close() });
  const picked = punches.find((p) => p.id === punchId);
  if (!punches.length) return null;
  return (
    <>
      <button
        type="button"
        className="tap mt-3 text-sm font-medium text-brand underline-offset-2 hover:underline"
        onClick={() => dialog.current?.showModal()}
      >
        Forgot to Clock Out?
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="forgot-out"
        className="w-[min(30rem,calc(100vw-2rem))] m-auto rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <form action={send} className="p-4 sm:p-6">
          <h2 id="forgot-out" className="text-lg font-semibold">
            Forgot to Clock Out
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Pick the clock-in and the time you actually left. An administrator checks it and fixes your time sheet. Nothing changes until they
            approve.
          </p>
          <label className="mt-4 block text-sm">
            <span className="mb-1 block font-medium">Which clock-in</span>
            <select name="punchId" className="input" value={punchId} onChange={(e) => setPunchId(Number(e.target.value))}>
              {punches.map((p) => (
                <option key={p.id} value={p.id} disabled={!!p.requested}>
                  {formatShortDay(p.clockIn)}, in {formatTime(p.clockIn)}
                  {p.clockOut ? `, out ${formatTime(p.clockOut)}` : ", still on the clock"}
                  {p.title ? ` · ${p.title}` : ""}
                  {p.requested ? " (already asked)" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block font-medium">Time you left</span>
            <input
              key={picked?.id}
              type="datetime-local"
              name="clockOut"
              className="input"
              required
              min={picked ? boxValue(picked.clockIn) : undefined}
              max={boxValue(now)}
              defaultValue={picked?.clockOut ? boxValue(picked.clockOut) : ""}
            />
          </label>
          <label className="mt-3 block text-sm">
            <span className="mb-1 block font-medium">Note (optional)</span>
            <input name="note" className="input" maxLength={500} placeholder="Phone died, left with the truck, and so on" />
          </label>
          {state?.error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {state.error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn-primary" disabled={pending}>
              {pending ? "Sending…" : "Send Request"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
