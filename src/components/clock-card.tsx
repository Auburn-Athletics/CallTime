"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import { clockIn, clockOut, takeBreak } from "@/app/actions";
import type { ClockState } from "@/lib/data";
import { formatDay, formatShortDay, formatTime } from "@/lib/time";
import { opensInText } from "@/lib/opens-in";
import { clockText } from "@/lib/duration";
import { TimerControls, timerText, useTimer } from "@/components/use-timer";

const clock = clockText;
const secondsBetween = (a: string, b: string) => (Date.parse(`${b.replace(" ", "T")}Z`) - Date.parse(`${a.replace(" ", "T")}Z`)) / 1000;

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
export function ClockCard({
  state,
  token,
  bare = false,
  extra,
}: {
  state: ClockState;
  token?: string;
  bare?: boolean;
  /** Shown under Clock In while clocked out, like Running Late (Jake, 2026-11-26). */
  extra?: React.ReactNode;
}) {
  // On the clock, the card matches the Game Day countdown card (Jake, 2026-11-03; a dark scoreboard before that).
  // `bare`: it shares the Dashboard's control strip with the next game (look upgrade, Jake 2026-11-05).
  return (
    <section
      className={bare ? "p-4 sm:p-6" : state.open ? "gameday mb-6 rounded-xl p-4 sm:p-6 shadow-sm" : "card mb-6 p-4 sm:p-6"}
      aria-label="Time clock"
    >
      {state.open ? <OnTheClock key={state.open.clockIn} open={state.open} token={token} /> : <ClockInStep state={state} token={token} />}
      {!state.open && extra}
    </section>
  );
}

function OnTheClock({ open, token }: { open: NonNullable<ClockState["open"]>; token?: string }) {
  const onBreak = !!open.onBreakSince;
  // Counts up from what the server said when the page loaded, standing still on a break, as the person chose in
  // Profile › Accessibility Settings (Live, Calm, Paused or Hidden); each timer can also be paused here.
  const timer = useTimer(open.elapsedSeconds, 1, onBreak);
  const elapsed = timer.seconds;
  // What the confirmation says is the real time worked at the moment it opened, even if the display is paused or hidden.
  const [workedAtClockOut, setWorkedAtClockOut] = useState(open.elapsedSeconds);
  const [result, action, pending] = useActionState(clockOut, null);
  const [breakResult, breakAction, breakPending] = useActionState(takeBreak, null);
  const dialog = useRef<HTMLDialogElement>(null);
  // How far into the shift: time worked against the clock-in to the shift's end.
  const total = open.shiftEndsAt ? secondsBetween(open.clockIn, open.shiftEndsAt) : 0;
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          {onBreak ? (
            <p className="tally tally-wait on-dark-label !text-[#fcd34d]">On a Break</p>
          ) : (
            <p className="tally tally-live on-dark-label">You&rsquo;re On the Clock</p>
          )}
          <p className="mt-2 font-display text-3xl leading-none font-extrabold tracking-wide uppercase sm:text-4xl">
            {open.positionName ?? "Clocked In"}
          </p>
          {/* Clocked in with no shift (Nov 27 list, Jake): said plainly, and a scheduled shift they're missing is named. */}
          {open.noShift && (
            <p className="mt-2 inline-block rounded-md bg-amber-300/90 px-2 py-0.5 text-xs font-semibold text-slate-900">
              No shift: this time isn&rsquo;t tied to a scheduled shift
            </p>
          )}
          {open.missedShift && (
            <p className="mt-2 text-sm font-medium text-[#fcd34d]" role="status">
              Your shift ({open.missedShift}) has started, but this clock-in isn&rsquo;t for it. Clock out, then clock in for your shift, or ask a
              scheduler to fix it on Time Clock.
            </p>
          )}
          <p className="on-dark-muted mt-2 text-sm">
            {onBreak ? (
              <>Paused since {formatTime(open.onBreakSince!)}. Your time picks up again when you clock back in.</>
            ) : (
              [
                `Since ${formatTime(open.clockIn)}`,
                open.shiftEndsAt && `Shift ends ${formatTime(open.shiftEndsAt)}`,
                open.breakSeconds >= 60 && `${Math.round(open.breakSeconds / 60)} min on break`,
              ]
                .filter(Boolean)
                .join(" · ")
            )}
          </p>
        </div>
        <div className="text-right">
          {timer.hidden ? (
            <span className="score-digits block text-xl sm:text-2xl">Timer hidden</span>
          ) : (
            <span className={`score-digits block text-3xl sm:text-4xl ${onBreak ? "opacity-60" : ""}`} aria-label="Time worked" role="timer">
              {timerText(elapsed, timer.calm)}
            </span>
          )}
          <span className="on-dark-muted block text-xs font-semibold">{onBreak ? "worked before the break" : "worked so far"}</span>
          {!onBreak && <TimerControls t={timer} className="on-dark-muted mt-1" />}
        </div>
      </div>
      {total > 0 && (
        <div className="score-bar mt-4" aria-hidden>
          <div style={{ width: `${Math.min(100, Math.round((elapsed / total) * 100))}%` }} />
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <form action={breakAction} className="min-w-40 flex-1 sm:flex-none">
          {token && <input type="hidden" name="token" value={token} />}
          {onBreak && <input type="hidden" name="back" value="1" />}
          <button
            className={`btn w-full ${onBreak ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border border-[rgb(255_255_255/0.25)] bg-[rgb(255_255_255/0.12)] !text-[#fcd34d] hover:bg-[rgb(255_255_255/0.2)]"}`}
            disabled={breakPending}
          >
            {breakPending ? "One moment…" : onBreak ? "Clock Back In" : "Take a Break"}
          </button>
        </form>
        <button
          type="button"
          className="btn min-w-40 flex-1 border border-[#fca5a5] bg-transparent text-white hover:bg-[rgb(220_38_38/0.35)] sm:flex-none"
          onClick={() => {
            setWorkedAtClockOut(onBreak ? open.elapsedSeconds : timer.read());
            dialog.current?.showModal();
          }}
        >
          Clock Out
        </button>
      </div>
      <Notice state={breakResult?.error ? breakResult : null} />
      <Notice state={result} />
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Confirm clock out"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        <form action={action} onSubmit={() => setTimeout(() => dialog.current?.close())} className="p-4 sm:p-6 text-center">
          {token && <input type="hidden" name="token" value={token} />}
          <h2 className="text-lg font-semibold">Clock out?</h2>
          <p className="mt-1 mb-4 text-sm text-slate-600">
            You&rsquo;ve worked {clock(workedAtClockOut)}
            {open.breakSeconds >= 60 && `, not counting ${Math.round(open.breakSeconds / 60)} min on break`}. Your hours go to an administrator for
            approval.
          </p>
          {/* Required (Jake, 2026-10-16); starts with the game and position when the clock-in was for a shift. */}
          <label className="mb-6 block text-left text-sm">
            <span className="label">Clock-Out Note</span>
            <textarea
              name="note"
              required
              maxLength={500}
              rows={2}
              defaultValue={open.suggestedNote}
              placeholder="Event and position worked, like: Volleyball vs. LSU, Camera"
              className="input"
            />
          </label>
          <button className="btn btn-lg min-h-14 w-full rounded-2xl text-lg bg-red-600 text-white hover:bg-red-700" disabled={pending}>
            {pending ? "Clocking out…" : "Confirm Clock Out"}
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
        {/* Only after clocking out of this shift: a badge left over from the last shift read like a missed punch (walkthrough, Dec 7). */}
        {state.lastOut && (!shift || state.lastOut.clockOut >= shift.startsAt) && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">Clocked out</span>
        )}
      </div>

      {state.lastOut && (
        <p className="mb-3 text-sm text-slate-500">
          Last clocked out at {formatTime(state.lastOut.clockOut)}. {state.lastOut.approved ? "Approved." : "Waiting for approval."}
        </p>
      )}

      {shift && !shift.canClockIn && !picking && (
        <>
          {/* A waiting notice, not a greyed-out button: it looked like a field you couldn't fill in (walkthrough, Dec 21). */}
          <div
            role="status"
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 px-4 py-3 text-center text-lg font-semibold text-slate-700"
          >
            <span aria-hidden>⏱</span>
            <OpensIn now={state.now} opensAt={shift.opensAt} />
          </div>
          <p className="mt-2 text-center text-sm text-slate-500">
            {shift.earlyMinutes === null
              ? `Clock in opens on ${formatDay(shift.startsAt)}, the day of your shift.`
              : `Opens at ${formatTime(shift.opensAt)}, ${shift.earlyMinutes} minutes before your shift.`}
          </p>
        </>
      )}

      {shift?.canClockIn && !picking && (
        <button type="button" className="btn-cta btn-lg min-h-14 w-full rounded-2xl text-lg" onClick={() => setPicking(true)}>
          Clock In
        </button>
      )}

      {state.checksLocation && (shift || state.anytime.length > 0) && (
        <p className="mt-3 text-xs text-slate-500">
          While you&rsquo;re clocked in, CallTime checks this phone&rsquo;s location to clock you out automatically if you leave work. It only checks
          while CallTime is open and you&rsquo;re on the clock, and your location isn&rsquo;t saved (if it clocks you out, your time sheet notes how
          far away you were). Your phone will ask first.
        </p>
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
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm ${positionId === String(p.id) ? "border-brand bg-brand-light font-medium" : "border-slate-200"}`}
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
            <button className="btn-primary btn-lg flex-1" disabled={!positionId || pending}>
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
    <form action={action} className="mt-6 border-t border-slate-100 pt-4">
      {token && <input type="hidden" name="token" value={token} />}
      <input type="hidden" name="anytime" value="1" />
      <fieldset>
        <legend className="label">Office Hours &amp; training (no shift needed)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {positions.map((p) => (
            <label
              key={p.id}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-3 text-sm ${positionId === String(p.id) ? "border-brand bg-brand-light font-medium" : "border-slate-200"}`}
            >
              <input type="radio" name="positionId" value={p.id} checked={positionId === String(p.id)} onChange={() => setPositionId(String(p.id))} />
              {p.name}
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn-secondary mt-3 w-full" disabled={!positionId || pending}>
        {pending ? "Clocking in…" : "Clock in"}
      </button>
      <Notice state={result} />
    </form>
  );
}

/**
 * The waiting Clock In button always says how long until it opens (Jake, 2026-11-26; before, only the last hour):
 * "Clock In opens in 2:38:05", written like every other timer.
 */
function OpensIn({ now, opensAt }: { now: string; opensAt: string }) {
  const left = secondsBetween(now, opensAt);
  // Ticks like every other timer, as the person chose in Profile › Accessibility Settings.
  const t = useTimer(Math.max(0, Math.round(left)), -1);
  return (
    <span className="time">
      Clock In opens {t.hidden ? "soon" : `in ${t.calm ? timerText(t.seconds, true, "countdown") : opensInText(t.seconds)}`}
    </span>
  );
}
