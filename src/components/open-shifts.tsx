"use client";

import { useActionState, useState } from "react";
import { pickUpShift } from "@/app/actions";
import { useActionDone } from "@/components/toaster";
import type { OpenShiftOffer } from "@/lib/data";
import { formatDay, formatTime } from "@/lib/time";

/** Open shifts the person can pick up, each with a Pick up button. `token` is set on a My schedule link page. */
export function OpenShifts({ offers, token }: { offers: OpenShiftOffer[]; token?: string }) {
  // One action for the list, so its message stays after the picked shift leaves the list.
  const [state, action, pending] = useActionState(pickUpShift, null);
  // A toast once it is picked up or requested (Dec 1 list, Jake: toasts on all requests).
  useActionDone(state, { toastErrors: true });
  const message = <Message state={state} />;
  if (!offers.length) return message;
  return (
    <section className="mb-6" aria-label="Open shifts">
      {message}
      <h2 className="mb-3 font-semibold">
        Open shifts you can pick up <span className="text-slate-500">({offers.length})</span>
      </h2>
      <OfferList offers={offers} token={token} action={action} pending={pending} />
    </section>
  );
}

/**
 * Released Shift Board on an employee's Dashboard (Jake, 2026-11-20): shifts coworkers released that this
 * person could work. The list is already filtered by openShiftsFor: sent to them, qualified for the position
 * and show type, in their department, free for the whole shift, not on that game, and under their weekly
 * hour limit. Unlike the open shift list, the board stays on the Dashboard when it's empty so people know
 * where to look.
 */
export function ReleasedShiftBoard({ offers }: { offers: OpenShiftOffer[] }) {
  const [state, action, pending] = useActionState(pickUpShift, null);
  useActionDone(state, { toastErrors: true });
  return (
    <section id="released" className="mb-6 scroll-mt-4" aria-labelledby="released-title">
      <Message state={state} />
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="released-title" className="section-title">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700" aria-hidden>
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M7 7h10v10M7 17 17 7" />
            </svg>
          </span>
          Released Shift Board
          {offers.length > 0 && <span className="text-slate-500">({offers.length})</span>}
        </h2>
        <p className="text-xs text-slate-500">Only shifts you can work</p>
      </div>
      {offers.length ? (
        <OfferList offers={offers} action={action} pending={pending} />
      ) : (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center text-sm text-slate-500">
          No released shifts for you right now. When a coworker releases a shift you can work, it shows up here.
        </p>
      )}
    </section>
  );
}

function Message({ state }: { state: { ok?: string; error?: string } | null | undefined }) {
  return state?.ok ? (
    <p className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
      {state.ok}
    </p>
  ) : state?.error ? (
    <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
      {state.error}
    </p>
  ) : null;
}

function OfferList({
  offers,
  token,
  action,
  pending,
}: {
  offers: OpenShiftOffer[];
  token?: string;
  action: (form: FormData) => void;
  pending: boolean;
}) {
  return (
    <ul className="card divide-y divide-slate-100">
      {offers.map((o) => (
        <Offer key={o.released ? `r${o.shiftId}` : `${o.eventId}-${o.positionId}`} offer={o} token={token} action={action} pending={pending} />
      ))}
    </ul>
  );
}

const hrs = (h: number) => `${Math.round(h * 10) / 10} ${h === 1 ? "hr" : "hrs"}`;

/**
 * Picking up takes two taps (Pick up, then Request shift) and sends a request
 * an administrator approves from their dashboard (Jake, 2026-10-15). Until
 * then the shift shows as requested, with a way to cancel.
 */
function Offer({ offer, token, action, pending }: { offer: OpenShiftOffer; token?: string; action: (form: FormData) => void; pending: boolean }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="p-4 text-sm">
      <form action={action} className="flex flex-wrap items-center justify-between gap-3">
        {token && <input type="hidden" name="token" value={token} />}
        <input type="hidden" name="eventId" value={offer.eventId} />
        <input type="hidden" name="positionId" value={offer.positionId} />
        {offer.released && (
          <>
            <input type="hidden" name="released" value="1" />
            <input type="hidden" name="shiftId" value={offer.shiftId} />
          </>
        )}
        <div className="min-w-0">
          <p className="font-semibold text-brand">{formatDay(offer.startsAt)}</p>
          <p className="font-medium">{offer.title}</p>
          <p className="text-slate-600">
            {offer.positionName} · {formatTime(offer.startsAt)} – {formatTime(offer.endsAt)}
            {offer.venue && ` · ${offer.venue}`}
          </p>
          {offer.released ? (
            <p className="text-xs text-violet-800">
              Released by {offer.released.byName}
              {offer.released.note && <span className="text-slate-600">: &ldquo;{offer.released.note}&rdquo;</span>}
            </p>
          ) : (
            <p className="text-xs text-sky-800">
              {offer.spots} open {offer.spots === 1 ? "spot" : "spots"}
            </p>
          )}
          {offer.requested && <p className="mt-1 text-xs font-semibold text-amber-700">Requested · waiting for an administrator to approve</p>}
          {/* No hours left that week on the employee side (Jake, 2026-10-15). */}
          <p className="text-xs text-slate-500">{hrs(offer.hours)} shift</p>
        </div>
        {offer.requested ? (
          <button name="cancel" value="1" className="btn-secondary" disabled={pending}>
            Cancel Request
          </button>
        ) : asking ? (
          <div className="flex gap-2">
            <button type="button" className="btn-secondary" onClick={() => setAsking(false)} disabled={pending}>
              Cancel
            </button>
            <button className="btn-primary" disabled={pending}>
              {pending ? "Sending…" : "Request shift"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn-primary" onClick={() => setAsking(true)}>
            Pick Up
          </button>
        )}
      </form>
    </li>
  );
}
