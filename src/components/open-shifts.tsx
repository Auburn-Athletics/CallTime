"use client";

import { useActionState } from "react";
import { pickUpShift } from "@/app/actions";
import type { OpenShiftOffer } from "@/lib/data";
import { formatDay, formatTime } from "@/lib/time";

/** Open shifts the person can pick up, each with a Pick up button. `token` is set on a My schedule link page. */
export function OpenShifts({ offers, token }: { offers: OpenShiftOffer[]; token?: string }) {
  // One action for the list, so its message stays after the picked shift leaves the list.
  const [state, action, pending] = useActionState(pickUpShift, null);
  const message = state?.ok ? (
    <p className="mb-6 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
      {state.ok}
    </p>
  ) : state?.error ? (
    <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
      {state.error}
    </p>
  ) : null;
  if (!offers.length) return message;
  return (
    <section className="mb-6" aria-label="Open shifts">
      {message}
      <h2 className="mb-3 font-semibold">
        Open shifts you can pick up <span className="text-slate-400">({offers.length})</span>
      </h2>
      <ul className="card divide-y divide-slate-100">
        {offers.map((o) => (
          <Offer key={`${o.eventId}-${o.positionId}`} offer={o} token={token} action={action} pending={pending} />
        ))}
      </ul>
    </section>
  );
}

function Offer({ offer, token, action, pending }: { offer: OpenShiftOffer; token?: string; action: (form: FormData) => void; pending: boolean }) {
  return (
    <li className="p-4 text-sm">
      <form action={action} className="flex flex-wrap items-center justify-between gap-3">
        {token && <input type="hidden" name="token" value={token} />}
        <input type="hidden" name="eventId" value={offer.eventId} />
        <input type="hidden" name="positionId" value={offer.positionId} />
        <div className="min-w-0">
          <p className="font-semibold text-brand">{formatDay(offer.startsAt)}</p>
          <p className="font-medium">{offer.title}</p>
          <p className="text-slate-600">
            {offer.positionName} · {formatTime(offer.startsAt)} – {formatTime(offer.endsAt)}
            {offer.venue && ` · ${offer.venue}`}
          </p>
          <p className="text-xs text-sky-800">
            {offer.spots} open {offer.spots === 1 ? "spot" : "spots"}
          </p>
        </div>
        <button className="btn-primary" disabled={pending}>
          {pending ? "Picking up…" : "Pick up"}
        </button>
      </form>
    </li>
  );
}
