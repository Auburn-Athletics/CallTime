"use client";

import { useActionState } from "react";
import {
  saveClockInEarly,
  saveEmailSender,
  saveFeedbackCopy,
  saveGameDayContact,
  saveLateRules,
  saveReminderTimes,
  saveWeekAheadTime,
} from "./actions";
import { PersonSelect, type PersonOption } from "@/components/person-select";
import { formatTime, WEEKDAY_LONG } from "@/lib/time";
import { CLOCK_IN_EARLY_CHOICES, duration, FIRST_REMINDER_CHOICES, LATE_CHOICES, SECOND_REMINDER_CHOICES } from "@/lib/rules";

type Result = { error?: string; ok?: string } | null;

// React puts a form's dropdowns back to the choice they first showed after it saves, so each <select> is keyed on the
// saved value: a new value makes a fresh dropdown that starts on it (Jake, 2026-10-21: The Week Ahead time "reverted").

function Saved({ state }: { state: Result }) {
  if (state?.error)
    return (
      <span className="text-sm text-red-700" role="alert">
        {state.error}
      </span>
    );
  if (state?.ok)
    return (
      <span className="text-sm text-emerald-700" role="status">
        {state.ok}
      </span>
    );
  return null;
}

const minutes = (m: number) => `${m} ${m === 1 ? "minute" : "minutes"}`;

/** Admin settings › Scheduling › Clock-In Window (Jake, 2026-10-21: a dropdown, with 20, 30 and Any Time). */
export function ClockInWindowForm({ early }: { early: number | null }) {
  const [state, action, pending] = useActionState(saveClockInEarly, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        <span className="label">Clock in opens</span>
        <select key={early ?? "any"} name="minutes" defaultValue={early === null ? "any" : String(early)} className="input w-auto">
          {CLOCK_IN_EARLY_CHOICES.map((m) => (
            <option key={m} value={m}>
              {minutes(m)} before
            </option>
          ))}
          <option value="any">Any Time (the day of the shift)</option>
        </select>
      </label>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <Saved state={state} />
    </form>
  );
}

/** Admin settings › Scheduling › Late Clock-Ins: when time sheets mark someone late, and the minutes the report lists. */
export function LateRulesForm({ lateAfter, from, to }: { lateAfter: number; from: number; to: number | null }) {
  const [state, action, pending] = useActionState(saveLateRules, null);
  const options = LATE_CHOICES.map((m) => (
    <option key={m} value={m}>
      {minutes(m)}
    </option>
  ));
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="label">Time sheets mark late after</span>
          <select key={lateAfter} name="lateAfter" defaultValue={lateAfter} className="input w-auto">
            {options}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Late Clock-Ins report from</span>
          <select key={from} name="from" defaultValue={from} className="input w-auto">
            {options}
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Up to</span>
          <select key={to ?? "off"} name="to" defaultValue={to === null ? "off" : to} className="input w-auto">
            {options}
            <option value="off">No limit</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save Late Times"}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/** Admin settings › Notifications › Shift Reminders: when the two reminders before a shift go out. */
export function ReminderTimesForm({ first, second }: { first: number | null; second: number | null }) {
  const [state, action, pending] = useActionState(saveReminderTimes, null);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="label">First reminder</span>
          <select key={first ?? "off"} name="first" defaultValue={first === null ? "off" : first} className="input w-auto">
            {FIRST_REMINDER_CHOICES.map((m) => (
              <option key={m} value={m}>
                {duration(m)} before
              </option>
            ))}
            <option value="off">Off</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="label">Second reminder</span>
          <select key={second ?? "off"} name="second" defaultValue={second === null ? "off" : second} className="input w-auto">
            {SECOND_REMINDER_CHOICES.map((m) => (
              <option key={m} value={m}>
                {duration(m)} before
              </option>
            ))}
            <option value="off">Off</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save Reminder Times"}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/** Admin settings › Notifications › The Week Ahead: the day and hour it goes out (shared by every administrator). */
export function WeekAheadTimeForm({ day, hour }: { day: number; hour: number }) {
  const [state, action, pending] = useActionState(saveWeekAheadTime, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="text-sm">
        <span className="label">Sent on</span>
        <select key={day} name="day" defaultValue={day} className="input w-auto">
          {WEEKDAY_LONG.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        <span className="label">At</span>
        <select key={hour} name="hour" defaultValue={hour} className="input w-auto">
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {formatTime(`2026-01-01 ${String(h).padStart(2, "0")}:00:00`)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save Send Time"}
      </button>
      <Saved state={state} />
    </form>
  );
}

/** Admin settings › Notifications › Email Sender. */
export function EmailSenderForm({ fromName, replyTo, placeholder }: { fromName: string | null; replyTo: string | null; placeholder: string }) {
  const [state, action, pending] = useActionState(saveEmailSender, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="label">From name</span>
          <input name="fromName" maxLength={60} defaultValue={fromName ?? ""} placeholder={placeholder} className="input" />
        </label>
        <label className="block text-sm">
          <span className="label">Replies go to</span>
          <input
            name="replyTo"
            type="email"
            multiple
            maxLength={600}
            defaultValue={replyTo ?? ""}
            placeholder="you@school.edu, coworker@school.edu"
            aria-describedby="reply-to-hint"
            className="input"
          />
          <span id="reply-to-hint" className="mt-1 block text-xs text-slate-500">
            Add more than one by putting a comma between them.
          </span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save Sender"}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}

/** Admin settings › Notifications › Feedback Copies. */
export function FeedbackCopyForm({ to }: { to: string | null }) {
  const [state, action, pending] = useActionState(saveFeedbackCopy, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="block min-w-0 flex-1 text-sm sm:max-w-sm">
        <span className="label">Also send a copy to</span>
        <input name="to" type="email" maxLength={200} defaultValue={to ?? ""} placeholder="you@school.edu" className="input" />
      </label>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <Saved state={state} />
    </form>
  );
}

/** Admin settings › Scheduling › Game Day Contact (Jake, 2026-11-17). Only people with a phone number are listed. */
export function GameDayContactForm({ personId, options }: { personId: number | null; options: PersonOption[] }) {
  const [state, action, pending] = useActionState(saveGameDayContact, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 text-sm sm:max-w-sm">
        <span className="label">Crew call</span>
        <PersonSelect
          key={personId ?? "none"}
          name="personId"
          label="Game Day Contact"
          options={[{ value: "", label: "No one (no Call button)" }, ...options]}
          defaultValue={personId ? String(personId) : ""}
        />
      </div>
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <Saved state={state} />
    </form>
  );
}
