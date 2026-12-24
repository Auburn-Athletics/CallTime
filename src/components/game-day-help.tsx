"use client";

import { useActionState, useState } from "react";
import { reportRunningLate } from "@/app/actions";
import { runningLateChoices } from "@/lib/clock";
import { addMinutes, formatTime } from "@/lib/time";

type Shift = { id: number; title: string | null; startsAt: string; runningLateMinutes: number | null; runningLateAt: string | null };

/**
 * Game-day help on an employee's Dashboard (Jake, 2026-11-17): from 3 hours before their shift until they clock in,
 * Running Late tells the producers how late they'll be (it shows on the Game Day Board), and Call Producer rings
 * the department's Game Day Contact (Admin settings › Scheduling). `token` is for the My schedule link.
 */
export function GameDayHelp({
  shift,
  contact,
  token,
  inline = false,
}: {
  shift: Shift;
  contact: { name: string; phone: string } | null;
  token?: string;
  /** Inside the time clock card, under Clock In (Jake, 2026-11-26), instead of a card of its own. */
  inline?: boolean;
}) {
  const [state, action, pending] = useActionState(reportRunningLate, null);
  const [open, setOpen] = useState(false);
  const told =
    shift.runningLateMinutes && shift.runningLateAt
      ? formatTime(addMinutes(shift.runningLateAt > shift.startsAt ? shift.runningLateAt : shift.startsAt, shift.runningLateMinutes))
      : null;
  return (
    <section aria-label="Game day help" className={inline ? "mt-4 border-t border-slate-100 pt-4 text-sm" : "card mt-4 p-4 text-sm"}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary tap" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {told ? "Change Running Late" : "Running Late"}
        </button>
        {contact && (
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="btn-secondary">
            Call {contact.name}
          </a>
        )}
        {told && !state?.ok && <span className="text-amber-800">Your producers know you&rsquo;ll be there around {told}.</span>}
      </div>
      {open && (
        <form action={action} className="mt-3">
          <input type="hidden" name="shiftId" value={shift.id} />
          {token && <input type="hidden" name="token" value={token} />}
          <p className="mb-2 text-slate-600">How late will you be for {shift.title ?? "your shift"}?</p>
          <div className="flex flex-wrap gap-2">
            {runningLateChoices().map((m) => (
              <button key={m} name="minutes" value={m} disabled={pending} className="btn-secondary min-w-16">
                {m < 60 ? `${m} min` : "1 hour"}
              </button>
            ))}
          </div>
        </form>
      )}
      {state?.error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-emerald-800" role="status">
          {state.ok}
        </p>
      )}
    </section>
  );
}
