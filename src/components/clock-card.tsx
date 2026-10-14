"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { clockIn, clockOut } from "@/app/actions";
import type { ClockState } from "@/lib/data";
import { formatShortDay, formatTime } from "@/lib/time";

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (s: number) => `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
const secondsBetween = (a: string, b: string) => (Date.parse(`${b.replace(" ", "T")}Z`) - Date.parse(`${a.replace(" ", "T")}Z`)) / 1000;

/** Seconds on the clock, counting up from what the server said when the page loaded. */
function useElapsed(start: number) {
  const [elapsed, setElapsed] = useState(start);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setElapsed(start + Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [start]);
  return elapsed;
}

function Notice({ state }: { state: { error?: string; ok?: string } | null }) {
  if (state?.error)
    return (
      <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
        {state.ok}
      </p>
    );
  return null;
}

/**
 * Crew clock in and out here: pick the position, clock in (from 5, 10 or 15 minutes
 * before the shift, per Admin settings), watch the timer, then clock out with a confirmation.
 * `token` is set on a My schedule link page; otherwise it's the signed-in person.
 */
export function ClockCard({ state, token }: { state: ClockState; token?: string }) {
  return (
    <section className="card mb-6 p-5" aria-label="Time clock">
      {state.open ? <OnTheClock key={state.open.clockIn} open={state.open} token={token} /> : <ClockInStep state={state} token={token} />}
    </section>
  );
}

function OnTheClock({ open, token }: { open: NonNullable<ClockState["open"]>; token?: string }) {
  const elapsed = useElapsed(open.elapsedSeconds);
  const [result, action, pending] = useActionState(clockOut, null);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="text-center">
      <p className="flex items-center justify-center gap-2 text-sm font-semibold text-emerald-700">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" aria-hidden />
        You&rsquo;re On the Clock
      </p>
      <p className="my-2 text-5xl font-semibold tabular-nums" aria-label="Time on the clock" role="timer">
        {clock(elapsed)}
      </p>
      <p className="mb-4 text-sm text-slate-500">
        Since {formatTime(open.clockIn)}
        {open.positionName && ` · ${open.positionName}`}
      </p>
      <button
        type="button"
        className="btn w-full max-w-xs bg-red-600 py-3 text-base text-white hover:bg-red-700"
        onClick={() => dialog.current?.showModal()}
      >
        Clock out
      </button>
      <Notice state={result} />
      <dialog
        ref={dialog}
        aria-label="Confirm clock out"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <form action={action} onSubmit={() => setTimeout(() => dialog.current?.close())} className="p-5 text-center">
          {token && <input type="hidden" name="token" value={token} />}
          <h2 className="text-lg font-semibold">Clock out?</h2>
          <p className="mt-1 mb-5 text-sm text-slate-600">
            You&rsquo;ve been on the clock {clock(elapsed)}. Your hours go to an administrator for approval.
          </p>
          <button className="btn w-full bg-red-600 py-3 text-base text-white hover:bg-red-700" disabled={pending}>
            {pending ? "Clocking out…" : "Confirm clock out"}
          </button>
          <button type="button" className="btn-secondary mt-2 w-full" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </form>
      </dialog>
    </div>
  );
}

function ClockInStep({ state, token }: { state: ClockState; token?: string }) {
  const router = useRouter();
  const [result, action, pending] = useActionState(clockIn, null);
  const [picking, setPicking] = useState(false);
  const [positionId, setPositionId] = useState("");
  const shift = state.shift;

  // When clock-in opens while the page is up, refresh so the button turns on.
  useEffect(() => {
    if (!shift || shift.canClockIn) return;
    const wait = secondsBetween(state.now, shift.opensAt) * 1000;
    if (wait > 12 * 3600_000) return;
    const t = setTimeout(() => router.refresh(), wait + 1000);
    return () => clearTimeout(t);
  }, [shift, state.now, router]);

  return (
    <div>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">Time clock</h2>
          {shift ? (
            <p className="text-sm text-slate-600">
              {shift.startsAt.slice(0, 10) === state.now.slice(0, 10) ? "Today" : formatShortDay(shift.startsAt)}: {shift.title}, {shift.positionName}
              , {formatTime(shift.startsAt)} – {formatTime(shift.endsAt)}
            </p>
          ) : (
            <p className="text-sm text-slate-500">No upcoming shift to clock in for.</p>
          )}
        </div>
        <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">Clocked out</span>
      </div>

      {state.lastOut && (
        <p className="mb-3 text-sm text-slate-500">
          Last clocked out at {formatTime(state.lastOut.clockOut)}. {state.lastOut.approved ? "Approved." : "Waiting for approval."}
        </p>
      )}

      {shift && !shift.canClockIn && !picking && (
        <>
          <button type="button" className="btn-primary w-full py-3 text-base" disabled>
            Clock in
          </button>
          <p className="mt-2 text-center text-sm text-slate-500">
            Clock in opens at {formatTime(shift.opensAt)}, {shift.earlyMinutes} minutes before your shift.
          </p>
        </>
      )}

      {shift?.canClockIn && !picking && (
        <button type="button" className="btn-primary w-full py-3 text-base" onClick={() => setPicking(true)}>
          Clock in
        </button>
      )}

      {shift?.canClockIn && picking && (
        <form action={action}>
          {token && <input type="hidden" name="token" value={token} />}
          <fieldset>
            <legend className="label">What position are you working?</legend>
            {state.positions.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {state.positions.map((p) => (
                  <label
                    key={p.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${positionId === String(p.id) ? "border-brand bg-brand-light font-medium" : "border-slate-200"}`}
                  >
                    <input
                      type="radio"
                      name="positionId"
                      value={p.id}
                      checked={positionId === String(p.id)}
                      onChange={() => setPositionId(String(p.id))}
                    />
                    {p.name}
                    {p.id === shift.positionId && <span className="ml-auto text-xs font-normal text-slate-500">Scheduled</span>}
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-sm text-amber-800">You aren&rsquo;t approved for any positions yet. Ask an administrator.</p>
            )}
          </fieldset>
          <div className="mt-4 flex gap-2">
            <button className="btn-primary flex-1 py-3 text-base" disabled={!positionId || pending}>
              {pending ? "Clocking in…" : "Clock in"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setPicking(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      <Notice state={result} />
      {state.anytime.length > 0 && <AnytimeClockIn positions={state.anytime} token={token} />}
    </div>
  );
}

/** Office Hours and training areas: schedulers clock in any time, no shift needed. */
function AnytimeClockIn({ positions, token }: { positions: ClockState["anytime"]; token?: string }) {
  const [result, action, pending] = useActionState(clockIn, null);
  const [positionId, setPositionId] = useState(positions.length === 1 ? String(positions[0].id) : "");
  return (
    <form action={action} className="mt-5 border-t border-slate-100 pt-4">
      {token && <input type="hidden" name="token" value={token} />}
      <input type="hidden" name="anytime" value="1" />
      <fieldset>
        <legend className="label">Office Hours &amp; training (no shift needed)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {positions.map((p) => (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm ${positionId === String(p.id) ? "border-brand bg-brand-light font-medium" : "border-slate-200"}`}
            >
              <input type="radio" name="positionId" value={p.id} checked={positionId === String(p.id)} onChange={() => setPositionId(String(p.id))} />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn-secondary mt-3 w-full py-2.5" disabled={!positionId || pending}>
        {pending ? "Clocking in…" : "Clock in"}
      </button>
      <Notice state={result} />
    </form>
  );
}
