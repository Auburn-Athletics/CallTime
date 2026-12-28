"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { sendFeedback, type FeedbackKind } from "@/app/feedback-actions";
import { formatDay, formatTime, nowLocal } from "@/lib/time";
import { CheckIcon } from "@/components/ui";

const COPY: Record<FeedbackKind, { title: string; intro: string; label: string; placeholder: string }> = {
  feedback: {
    title: "Leave Feedback",
    intro: "Tell us what's working, what isn't, or anything that's confusing.",
    label: "Your feedback",
    placeholder: "What would you like us to know?",
  },
  feature: {
    title: "Request a Feature",
    intro: "Describe something you'd like the app to do.",
    label: "Your feature request",
    placeholder: "What should it do, and how would it help you?",
  },
};

/**
 * The pop-up behind Leave Feedback and Request a Feature in the photo menu
 * (Jake, 2026-10-15): name (required, filled in), the date and time it's sent,
 * and the message. It's emailed to Jake.
 */
export function FeedbackDialog({ kind, name, onClose }: { kind: FeedbackKind | null; name: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (kind && !dialog.current?.open) dialog.current?.showModal();
  }, [kind]);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={dialog}
      aria-label={kind ? COPY[kind].title : undefined}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(30rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
    >
      {kind && <FeedbackForm key={kind} kind={kind} name={name} close={() => dialog.current?.close()} />}
    </dialog>
  );
}

function FeedbackForm({ kind, name, close }: { kind: FeedbackKind; name: string; close: () => void }) {
  const [state, action, sending] = useActionState(sendFeedback, null);
  const [at] = useState(() => nowLocal());
  const copy = COPY[kind];
  if (state?.ok)
    return (
      <div className="space-y-4 p-4 sm:p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckIcon className="h-6 w-6" />
        </span>
        <p className="font-semibold">{state.ok}</p>
        <button type="button" onClick={close} className="btn-primary w-full">
          Done
        </button>
      </div>
    );
  return (
    <form action={action} className="space-y-4 p-4 sm:p-6">
      <input type="hidden" name="kind" value={kind} />
      <div>
        <h2 className="text-lg font-semibold">{copy.title}</h2>
        <p className="text-sm text-slate-500">{copy.intro}</p>
      </div>
      <label className="block text-sm">
        <span className="label">Your name</span>
        <input name="name" required maxLength={120} defaultValue={name} autoComplete="name" className="input" />
      </label>
      <div className="text-sm">
        <span className="label">Date and time</span>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-slate-700">
          {formatDay(at)}, {at.slice(0, 4)} at {formatTime(at)}
          <span className="ml-1 text-xs text-slate-500">(added when you send)</span>
        </p>
      </div>
      <label className="block text-sm">
        <span className="label">{copy.label}</span>
        {/* eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it */}
        <textarea name="message" required maxLength={5000} rows={6} placeholder={copy.placeholder} className="input" autoFocus />
      </label>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          {state.error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className="btn-secondary">
          Cancel
        </button>
        <button className="btn-primary" disabled={sending}>
          {sending ? "Sending…" : "Submit"}
        </button>
      </div>
    </form>
  );
}
