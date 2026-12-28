"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { deleteAvailability, saveAvailability } from "@/app/actions";
import { TimePicker } from "@/components/time-picker";
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from "@/lib/availability";
import { termOf } from "@/lib/tardies";

/** The last day of the semester `day` is in (YYYY-MM-DD). */
const lastDayOfTerm = (day: string) => new Date(Date.parse(`${termOf(day).end}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const addOneDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
import { dateLocale } from "@/lib/time";
import { XIcon } from "@/components/ui";
import { useActionDone } from "@/components/toaster";

export type SlotData = {
  id: number;
  startDay: string;
  startTime: string | null;
  endTime: string | null;
  repeatDays: number[];
  untilDay: string | null;
  notes: string | null;
};

export type DayEntry =
  | { kind: "slot"; key: string; label: string; repeat: string; slot: SlotData }
  | { kind: "day"; key: string; label: string }
  // Their own shift that day, so a conflict is easy to spot (Jake, 2026-11-26).
  | { kind: "shift"; key: string; label: string; title: string };

const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), { ...opts, timeZone: "UTC" });
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/**
 * A Sunday-to-Saturday week of someone's unavailable times. Tapping a day
 * opens the pop-up with that date filled in; tapping a time edits it.
 */
export function AvailabilityWeek({
  days,
  today,
  entries,
  person,
  token,
}: {
  days: string[];
  today: string;
  entries: Record<string, DayEntry[]>;
  person: { id: number; name: string };
  token?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<{ day: string; slot?: SlotData; round: number } | null>(null);
  const open = (day: string, slot?: SlotData) => {
    setEditing((e) => ({ day, slot, round: (e?.round ?? 0) + 1 }));
    setTimeout(() => dialog.current?.showModal());
  };

  return (
    <>
      <div className="card grid overflow-hidden md:grid-cols-7 md:divide-x md:divide-slate-100">
        {days.map((d) => {
          const list = entries[d] ?? [];
          return (
            <div
              key={d}
              className={`flex min-w-0 flex-col border-b border-slate-100 md:min-h-72 md:border-b-0 ${d === today ? "bg-brand-light/40" : ""}`}
            >
              <div
                className={`flex items-center justify-between gap-2 px-3 py-2 ${list.length ? "border-b border-slate-100" : "md:border-b md:border-slate-100"}`}
              >
                <p className="flex min-w-0 items-baseline gap-2 text-sm md:flex-col md:gap-0">
                  <span className="font-semibold">{dayLabel(d, { weekday: "short" })}</span>
                  {/* Today sits under the date on wide screens, so it can't run into the + (review, 2026-11-26). */}
                  <span className={d === today ? "font-semibold text-brand" : "text-slate-500"}>
                    {dayLabel(d, { month: "numeric", day: "numeric" })}
                    {d === today && <span className="ml-1 text-xs font-medium tracking-wide uppercase">Today</span>}
                  </span>
                </p>
                {/* On a phone a day with nothing on it is one line: a green "Available" pill beside the +. */}
                {!list.length && (
                  <span className="ml-auto rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800 md:hidden">Available</span>
                )}
                {/* Days that have passed can't be added to; times already on them stay where they are. */}
                {d >= today && (
                  <button
                    type="button"
                    onClick={() => open(d)}
                    className="min-h-11 min-w-11 rounded-md px-2 text-xl leading-none text-slate-500 hover:bg-slate-100 hover:text-brand md:min-h-7 md:min-w-7 md:text-lg"
                    aria-label={`Add unavailable time on ${dayLabel(d, { weekday: "long", month: "long", day: "numeric" })}`}
                  >
                    +
                  </button>
                )}
              </div>
              <div className={`flex flex-1 flex-col gap-2 p-2 ${list.length ? "" : "max-md:hidden"}`}>
                {list.map((e) =>
                  e.kind === "slot" ? (
                    <button
                      key={e.key}
                      type="button"
                      onClick={() => open(d, e.slot)}
                      className="rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-left text-xs text-red-900 hover:border-red-300"
                      title={e.slot.notes ?? undefined}
                    >
                      <span className="flex items-center gap-1 font-semibold">
                        <svg
                          viewBox="0 0 20 20"
                          className="h-3.5 w-3.5 shrink-0 text-red-500"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          aria-hidden
                        >
                          <circle cx="10" cy="10" r="7" />
                          <path d="M6.5 10h7" />
                        </svg>
                        {e.label}
                        {e.slot.repeatDays.length > 0 && (
                          <svg
                            viewBox="0 0 20 20"
                            className="ml-auto h-3.5 w-3.5 shrink-0 text-red-400"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            aria-label="Repeats"
                          >
                            <path d="M4 8a6 6 0 0110.5-3M16 12a6 6 0 01-10.5 3M14 2v3h-3M6 18v-3h3" />
                          </svg>
                        )}
                      </span>
                      {e.slot.notes && <span className="mt-0.5 block truncate text-red-800/80">{e.slot.notes}</span>}
                    </button>
                  ) : e.kind === "shift" ? (
                    <p key={e.key} className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-900" title={e.title}>
                      <span className="block font-semibold">
                        {token ? "Your shift" : "Shift"} · {e.label}
                      </span>
                      <span className="block truncate text-sky-800/80">{e.title}</span>
                    </p>
                  ) : (
                    <p key={e.key} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">
                      {e.label}
                    </p>
                  ),
                )}
                <button
                  type="button"
                  onClick={() => open(d)}
                  className={`flex-1 rounded-lg border border-dashed border-transparent text-xs text-slate-500 hover:border-slate-300 hover:text-brand ${list.length ? "hidden min-h-8 md:block" : "min-h-10"}`}
                  aria-hidden
                  tabIndex={-1}
                >
                  {list.length ? "" : "Available"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Unavailable time"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
      >
        {editing && (
          <SlotForm key={editing.round} day={editing.day} slot={editing.slot} person={person} token={token} close={() => dialog.current?.close()} />
        )}
      </dialog>
    </>
  );
}

function SlotForm({
  day,
  slot,
  person,
  token,
  close,
}: {
  day: string;
  slot?: SlotData;
  person: { id: number; name: string };
  token?: string;
  close: () => void;
}) {
  const [state, action, pending] = useActionState(saveAvailability, null);
  const [delState, del, deleting] = useActionState(deleteAvailability, null);
  const [startDay, setStartDay] = useState(slot?.startDay ?? day);
  const [allDay, setAllDay] = useState(slot ? !slot.startTime : false);
  const [from, setFrom] = useState(slot?.startTime ?? "08:00");
  const [to, setTo] = useState(slot?.endTime ?? "17:00");
  const [repeat, setRepeat] = useState<number[]>(slot?.repeatDays ?? []);
  // A class ends with the semester, so a new repeat stops at the end of this one unless they change it (walkthrough, 2026-11-13).
  const [ends, setEnds] = useState(slot ? !!slot.untilDay : true);
  const [until, setUntil] = useState(slot?.untilDay ?? lastDayOfTerm(day));
  // The end follows the start date's semester until they pick one themselves (Nov 27 list, Jake: classes for spring
  // entered in December were cut off on Dec 31).
  const [untilPicked, setUntilPicked] = useState(!!slot?.untilDay);
  useEffect(() => {
    if (!untilPicked && startDay) setUntil(lastDayOfTerm(startDay));
  }, [startDay, untilPicked]);
  const thisTermEnd = lastDayOfTerm(startDay || day);
  const nextTermEnd = lastDayOfTerm(addOneDay(thisTermEnd));
  // The window closes as soon as the save finishes, and a toast says it worked (Nov 30 list, Jake). A save that
  // overlaps one of their shifts stays open so they can read the warning (Nov 27 list, Jake).
  useActionDone(state, { onOk: () => !state?.ok?.includes("Heads up") && close(), refresh: false });
  useActionDone(delState, { onOk: close, refresh: false });

  const toggleDay = (d: number) => setRepeat((r) => (r.includes(d) ? r.filter((x) => x !== d) : [...r, d].sort()));
  const badTimes = !allDay && to <= from;
  const message = delState?.ok ?? state?.ok;
  const error = state?.error ?? delState?.error;

  return (
    <form action={action} className="flex max-h-[90vh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
        <h2 className="text-lg font-semibold">{slot ? "Edit unavailable time" : "New unavailable time"}</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>

      <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
        {token ? <input type="hidden" name="token" value={token} /> : <input type="hidden" name="personId" value={person.id} />}
        {slot && <input type="hidden" name="slotId" value={slot.id} />}
        {!allDay && (
          <>
            <input type="hidden" name="startTime" value={from} />
            <input type="hidden" name="endTime" value={to} />
          </>
        )}

        <p className="text-sm">
          <span className="label">Employee</span>
          <span className="font-medium">{person.name}</span>
        </p>

        <label className="block text-sm">
          <span className="label">Date</span>
          <input type="date" name="startDay" required value={startDay} onChange={(e) => setStartDay(e.target.value)} className="input" />
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="label mb-0">Not available</span>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="allDay" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} className="h-4 w-4 accent-brand" />
              All day
            </label>
          </div>
          {!allDay && (
            <div className="flex flex-wrap items-center gap-2">
              <TimePicker value={from} onChange={setFrom} label="Start time" />
              <span className="text-slate-500">to</span>
              <TimePicker value={to} onChange={setTo} label="End time" />
            </div>
          )}
          {badTimes && <p className="mt-1 text-xs text-red-700">The end time has to be after the start time.</p>}
        </div>

        <fieldset>
          <legend className="label">Repeat on</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_SHORT.map((w, i) => (
              <label
                key={w}
                className="flex h-9 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white"
              >
                <input
                  type="checkbox"
                  name="repeatDays"
                  value={i}
                  checked={repeat.includes(i)}
                  onChange={() => toggleDay(i)}
                  className="sr-only"
                  aria-label={WEEKDAY_NAMES[i]}
                />
                {w}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {repeat.length
              ? `Repeats every ${repeat.map((d) => WEEKDAY_NAMES[d]).join(", ")} starting ${dayLabel(startDay || day, { month: "short", day: "numeric" })}.`
              : "Does not repeat. Pick days, like Mon, Wed and Fri for a class."}
            {!repeat.length && startDay && (
              <button type="button" className="ml-1 font-medium text-brand hover:underline" onClick={() => setRepeat([weekday(startDay)])}>
                Repeat every {WEEKDAY_NAMES[weekday(startDay)]}
              </button>
            )}
          </p>
        </fieldset>

        {repeat.length > 0 && (
          <div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="ends" checked={ends} onChange={(e) => setEnds(e.target.checked)} className="h-4 w-4 accent-brand" />
              Repeat until
            </label>
            {ends ? (
              <>
                <input
                  type="date"
                  name="untilDay"
                  required
                  min={startDay}
                  value={until}
                  onChange={(e) => {
                    setUntil(e.target.value);
                    setUntilPicked(true);
                  }}
                  className="input mt-2"
                  aria-label="Last day it repeats"
                />
                <p className="mt-1 text-xs text-slate-600">
                  Stops after {dayLabel(until, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                  {until === thisTermEnd ? `, the end of ${termOf(startDay || day).label}` : ""}. Change it if your class runs longer.
                </p>
                <div className="mt-1 flex flex-wrap gap-1 text-xs">
                  {[
                    { label: `End of ${termOf(startDay || day).label}`, value: thisTermEnd },
                    { label: `End of ${termOf(addOneDay(thisTermEnd)).label}`, value: nextTermEnd },
                  ].map((o) => (
                    <button
                      key={o.value}
                      type="button"
                      aria-pressed={until === o.value}
                      onClick={() => {
                        setUntil(o.value);
                        setUntilPicked(true);
                      }}
                      className={`rounded-full px-2 py-1 font-medium ${until === o.value ? "bg-brand text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="mt-1 text-xs text-slate-500">Repeats until you remove it.</p>
            )}
          </div>
        )}

        <label className="block text-sm">
          <span className="label">Notes</span>
          <textarea name="notes" rows={2} defaultValue={slot?.notes ?? ""} className="input" placeholder="e.g. Class, or second job" />
        </label>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p
            className={`rounded-lg px-3 py-2 text-sm ${message.includes("Heads up") ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}
            role="status"
          >
            {message}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-slate-100 px-4 sm:px-6 py-3">
        {slot && (
          <button
            type="submit"
            formAction={del}
            formNoValidate
            className="mr-auto text-sm font-medium text-red-700 hover:underline"
            disabled={deleting}
            onClick={(e) => {
              if (!confirm(slot.repeatDays.length ? "Remove this time and every repeat of it?" : "Remove this time?")) e.preventDefault();
            }}
          >
            {deleting ? "Removing…" : "Delete"}
          </button>
        )}
        <button type="button" className="btn-secondary ml-auto" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={pending || badTimes || deleting || !!message}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
