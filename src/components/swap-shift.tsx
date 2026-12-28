"use client";

import { features } from "@/lib/features";
import { rules } from "@/lib/rules";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";
import { answerSwap, cancelSwap, requestSwap, swapChoices, type SwapChoice } from "@/app/swap-actions";
import { Avatar, SectionTitle } from "@/components/ui";
import { formatShortDay, formatTime } from "@/lib/time";
import { useActionDone } from "@/components/toaster";

const message = (state: { error?: string; ok?: string } | null) =>
  state?.error ? (
    <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
      {state.error}
    </p>
  ) : state?.ok ? (
    <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
      {state.ok}
    </p>
  ) : null;

/**
 * Swap Shift (Jake, 2026-10-20), beside Release Shift: pick a coworker's shift
 * to trade this one for. Only trades both people can work are listed. The
 * coworker accepts, then an administrator approves.
 */
export function SwapShift(props: { shiftId: number; label: string; token?: string }) {
  // Admin settings › Scheduling can turn swaps off (Jake, 2026-11-01).
  return features().swaps ? <SwapShiftButton {...props} /> : null;
}

function SwapShiftButton({ shiftId, label, token }: { shiftId: number; label: string; token?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [choices, setChoices] = useState<SwapChoice[] | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [picked, setPicked] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [loading, startLoading] = useTransition();
  const [state, send, sending] = useActionState(requestSwap, null);
  useActionDone(state);

  const open = () => {
    setChoices(null);
    setLoadError(undefined);
    setPicked(null);
    setQuery("");
    dialog.current?.showModal();
    startLoading(async () => {
      const r = await swapChoices(shiftId, token);
      setLoadError(r.error);
      setChoices(r.choices ?? []);
    });
  };
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (choices ?? []).filter((c) => !q || `${c.person.firstName} ${c.person.lastName} ${c.title} ${c.positionName}`.toLowerCase().includes(q));
  }, [choices, query]);
  const chosen = choices?.find((c) => c.shiftId === picked);

  return (
    <>
      <button
        type="button"
        className="tap rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
        onClick={open}
        disabled={sending}
      >
        {sending ? "Asking…" : "Swap Shift"}
      </button>
      {state && <div className="basis-full">{message(state)}</div>}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Swap Shift"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(46rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <form
          action={(form) => {
            send(form);
            dialog.current?.close();
          }}
          className="p-4 sm:p-6 text-sm"
        >
          {token && <input type="hidden" name="token" value={token} />}
          <input type="hidden" name="shiftId" value={shiftId} />
          <h2 className="text-lg font-semibold">Swap Shift</h2>
          <p className="text-slate-500">Yours: {label}</p>
          <p className="mt-3 text-slate-600">
            Pick a coworker&rsquo;s shift to trade for. Only trades you can both work are listed. They accept
            {rules().swapApproval === "auto" ? ", and the trade is done" : ", then an administrator approves"}.
          </p>
          {loading || !choices ? (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Finding shifts you could trade for…</p>
          ) : loadError ? (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {loadError}
            </p>
          ) : choices.length ? (
            <>
              <input
                type="search"
                className="input mt-3"
                placeholder="Search by name, game or position"
                aria-label="Search shifts"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="mt-2 max-h-72 overflow-y-auto rounded-lg border border-slate-200" role="radiogroup" aria-label="Shifts to swap with">
                <ul className="divide-y divide-slate-100">
                  {shown.map((c) => (
                    <li key={c.shiftId}>
                      <label
                        className={`flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50 ${picked === c.shiftId ? "bg-sky-50" : ""}`}
                      >
                        <input
                          type="radio"
                          name="withShiftId"
                          value={c.shiftId}
                          checked={picked === c.shiftId}
                          onChange={() => setPicked(c.shiftId)}
                          className="size-4 accent-sky-700"
                        />
                        <Avatar person={c.person} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">
                            {c.person.firstName} {c.person.lastName}
                          </span>
                          <span className="block text-slate-600">
                            {formatShortDay(c.startsAt)} · {c.title} · {c.positionName} · {formatTime(c.startsAt)} – {formatTime(c.endsAt)}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                  {!shown.length && <li className="px-3 py-3 text-slate-500">No shifts match &ldquo;{query}&rdquo;.</li>}
                </ul>
              </div>
              <label className="mt-3 block">
                <span className="label">Note (optional)</span>
                <input name="note" maxLength={500} className="input" placeholder="Like: I have a class that night" />
              </label>
            </>
          ) : (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
              No coworker has a shift you could trade for right now: you each need to be approved for, free for and under your hours for the
              other&rsquo;s shift. You can still release it.
            </p>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn-primary" disabled={!chosen}>
              {chosen ? `Ask ${chosen.person.firstName} to Swap` : "Pick a Shift"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export type SwapItem = {
  id: number;
  status: "asked" | "accepted";
  note: string | null;
  /** True when this person asked; false when they're being asked. */
  mine: boolean;
  other: string;
  give: string;
  get: string;
};

/** Swap requests the person is part of: answer ones they were asked, cancel their own. */
export function SwapRequests({ items, token }: { items: SwapItem[]; token?: string }) {
  if (!items.length) return null;
  return (
    <section className="mb-6">
      <div className="mb-3">
        <SectionTitle icon="swap">Shift Swaps</SectionTitle>
      </div>
      <ul className="card divide-y divide-slate-100">
        {items.map((s) => (
          <SwapItemRow key={s.id} item={s} token={token} />
        ))}
      </ul>
    </section>
  );
}

function SwapItemRow({ item: s, token }: { item: SwapItem; token?: string }) {
  const [answered, answer, answering] = useActionState(answerSwap, null);
  const [cancelled, cancel, cancelling] = useActionState(cancelSwap, null);
  // The row can drop off the list once answered, so the outcome also shows as a toast (Nov 27 list, Jake).
  useActionDone(answered, { toastErrors: true });
  useActionDone(cancelled, { toastErrors: true });
  const hidden = (
    <>
      {token && <input type="hidden" name="token" value={token} />}
      <input type="hidden" name="id" value={s.id} />
    </>
  );
  return (
    <li className="p-4 text-sm">
      <p className="font-semibold">{s.mine ? `You asked ${s.other} to swap` : `${s.other} wants to swap with you`}</p>
      <p className="mt-1 text-slate-700">
        <span className="font-medium">You&rsquo;d work:</span> {s.get}
      </p>
      <p className="text-slate-700">
        <span className="font-medium">You&rsquo;d give up:</span> {s.give}
      </p>
      {s.note && <p className="mt-1 text-slate-600">&ldquo;{s.note}&rdquo;</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!s.mine && s.status === "asked" ? (
          <>
            <form action={answer}>
              {hidden}
              <input type="hidden" name="answer" value="decline" />
              <button className="btn-secondary btn-sm tap" disabled={answering}>
                Decline
              </button>
            </form>
            <form action={answer}>
              {hidden}
              <input type="hidden" name="answer" value="accept" />
              <button className="btn-primary btn-sm tap" disabled={answering}>
                Accept
              </button>
            </form>
          </>
        ) : (
          <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
            {s.status === "asked" ? `Waiting on ${s.other}` : "Waiting for admin approval"}
          </span>
        )}
        {s.mine && (
          <form action={cancel}>
            {hidden}
            <button className="text-sm font-medium text-red-700 hover:underline" disabled={cancelling}>
              Cancel Request
            </button>
          </form>
        )}
      </div>
      {message(answered ?? cancelled)}
    </li>
  );
}
