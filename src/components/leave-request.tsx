"use client";

import { useActionState, useRef, useState } from "react";
import { useActionDone } from "@/components/toaster";
import { requestLeave } from "@/app/actions";
import { MONTHS, monthWeeks } from "./mini-calendar";
import { dateLocale, weekdayHeaders } from "@/lib/time";
import { PersonSelect } from "@/components/person-select";
import { RequiredNote, XIcon } from "@/components/ui";

const pad = (n: number) => String(n).padStart(2, "0");
const label = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString(dateLocale(), { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * A month calendar that picks one day, with month and year dropdowns, and
 * shades the whole leave between `start` and `end`.
 */
function LeaveCalendar({
  value,
  start,
  end,
  min,
  today,
  onPick,
  name,
}: {
  value: string;
  start: string;
  end: string;
  min: string;
  today: string;
  onPick: (d: string) => void;
  name: string;
}) {
  const shown = value || min;
  const [year, setYear] = useState(Number(shown.slice(0, 4)));
  const [month, setMonth] = useState(Number(shown.slice(5, 7)) - 1);
  const weeks = monthWeeks(year, month);
  const step = (dir: 1 | -1) => {
    const m = month + dir;
    setMonth((m + 12) % 12);
    if (m < 0) setYear(year - 1);
    if (m > 11) setYear(year + 1);
  };
  const thisYear = Number(today.slice(0, 4));
  const last = end || start;

  return (
    <div>
      <div className="mb-2 flex items-center gap-1">
        <button
          type="button"
          onClick={() => step(-1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label={`${name} previous month`}
        >
          ‹
        </button>
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          aria-label={`${name} month`}
          className="min-w-0 flex-1 rounded-md border-0 bg-transparent py-1 pl-1 text-sm font-semibold"
        >
          {MONTHS.map((m, i) => (
            <option key={m} value={i}>
              {m}
            </option>
          ))}
        </select>
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          aria-label={`${name} year`}
          className="rounded-md border-0 bg-transparent py-1 pl-1 text-sm font-semibold"
        >
          {[thisYear, thisYear + 1, thisYear + 2].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => step(1)}
          className="rounded-md px-2 py-1 text-slate-600 hover:bg-slate-100 max-sm:px-3 max-sm:py-2"
          aria-label={`${name} next month`}
        >
          ›
        </button>
      </div>
      <table data-nosort className="w-full text-center text-sm">
        <thead>
          <tr className="text-xs text-slate-500">
            {weekdayHeaders()
              .map((d) => d.slice(0, 2))
              .map((d) => (
                <th key={d} className="pb-1 font-medium">
                  {d}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((d) => {
                const inMonth = d.slice(0, 7) === `${year}-${pad(month + 1)}`;
                const inLeave = !!start && d >= start && d <= last;
                return (
                  <td key={d} className={`p-0 ${inLeave ? "bg-brand-light" : ""}`}>
                    <button
                      type="button"
                      onClick={() => onPick(d)}
                      disabled={d < min}
                      aria-label={`${name} ${label(d)}`}
                      aria-pressed={d === value}
                      className={`mx-auto my-0.5 flex h-9 w-9 items-center justify-center rounded-full time disabled:cursor-not-allowed disabled:text-slate-300 ${
                        d === value
                          ? "bg-brand font-semibold text-white"
                          : d === today
                            ? "bg-amber-200 font-semibold"
                            : inMonth
                              ? "hover:bg-slate-100"
                              : "text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      {Number(d.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A date box; tapping it opens the calendar under the two boxes. */
function DateField({ name, value, open, onToggle }: { name: string; value: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={name}
      className={`input flex min-w-0 flex-1 items-center justify-between gap-2 text-left ${value ? "" : "text-slate-500"} ${open ? "ring-2 ring-brand/30" : ""}`}
    >
      <span className="truncate">{value ? label(value) : name}</span>
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />
      </svg>
    </button>
  );
}

/**
 * The Request leave button and its pop-up: employee, dates of leave, notes,
 * Submit. With `person`, the employee is fixed (a crew member's own page).
 */
export function RequestLeave({
  people,
  person,
  token,
  today,
}: {
  people?: { id: number; name: string }[];
  person?: { id: number; name: string };
  token?: string;
  today: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [round, setRound] = useState(0);
  return (
    <>
      <button
        type="button"
        className="btn-primary"
        onClick={() => {
          setRound((r) => r + 1);
          setTimeout(() => dialog.current?.showModal());
        }}
      >
        Request Leave
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Request Leave"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto w-[min(30rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <LeaveForm key={round} people={people} person={person} token={token} today={today} close={() => dialog.current?.close()} />
      </dialog>
    </>
  );
}

function LeaveForm({
  people,
  person,
  token,
  today,
  close,
}: {
  people?: { id: number; name: string }[];
  person?: { id: number; name: string };
  token?: string;
  today: string;
  close: () => void;
}) {
  const [state, action, pending] = useActionState(requestLeave, null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [opened, setOpened] = useState<"start" | "end" | null>(null);
  const last = end || start;
  // Closes as soon as it's sent, with a toast and fresh lists (Nov 27 list, Jake).
  useActionDone(state, { onOk: close });

  return (
    <form action={action} className="flex max-h-[90vh] flex-col">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <h2 className="text-lg font-semibold">Request Leave</h2>
        <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
          <XIcon />
        </button>
      </div>
      <div className="space-y-4 overflow-y-auto p-5">
        <RequiredNote />
        {token && <input type="hidden" name="token" value={token} />}
        {person && !token && <input type="hidden" name="personId" value={person.id} />}
        <input type="hidden" name="startDay" value={start} />
        <input type="hidden" name="endDay" value={last} />
        {person && token ? null : person ? (
          // Employees asking for their own leave don't need their own name shown like a field (review, 2026-11-26).
          <div className="text-sm">
            <span className="label">Employee</span>
            <p className="font-medium">{person.name}</p>
          </div>
        ) : (
          <label className="block text-sm">
            <span className="label">Employee</span>
            <PersonSelect
              name="personId"
              required
              placeholder="Type a name"
              options={(people ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
            />
          </label>
        )}

        <div>
          <span className="label">Dates of leave</span>
          <div className="flex items-center gap-2">
            <DateField name="Start date" value={start} open={opened === "start"} onToggle={() => setOpened(opened === "start" ? null : "start")} />
            <span className="text-slate-500">–</span>
            <DateField name="End date" value={end} open={opened === "end"} onToggle={() => setOpened(opened === "end" ? null : "end")} />
          </div>
          {opened && (
            <div className="mt-2 rounded-xl border border-slate-200 p-3">
              <LeaveCalendar
                key={opened}
                name={opened === "start" ? "Start date" : "End date"}
                value={opened === "start" ? start : end}
                onPick={(d) => {
                  if (opened === "start") {
                    setStart(d);
                    if (end && end < d) setEnd("");
                  } else setEnd(d);
                }}
                start={start}
                end={end}
                min={opened === "end" && start ? start : today}
                today={today}
              />
              <div className="mt-2 flex justify-between border-t border-slate-100 pt-2">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={opened === "end" && !!start && today < start}
                  onClick={() => (opened === "start" ? (setStart(today), end && end < today && setEnd("")) : setEnd(today))}
                >
                  Today
                </button>
                <button type="button" className="btn-primary btn-sm" onClick={() => setOpened(opened === "start" && !end ? "end" : null)}>
                  Done
                </button>
              </div>
            </div>
          )}
          {start && (
            <p className="mt-1 text-xs text-slate-500">
              {daysBetween(start, last)} {daysBetween(start, last) === 1 ? "day" : "days"}
              {!end && " (leave the end date empty for one day)"}
            </p>
          )}
        </div>

        <label className="block text-sm">
          <span className="label">Notes</span>
          <textarea name="notes" rows={3} className="input" placeholder="Reason, or anything your supervisor should know" />
        </label>

        {state?.error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
            {state.error}
          </p>
        )}
        {state?.ok && (
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
            {state.ok}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3">
        <button type="button" className="btn-secondary" onClick={close}>
          Cancel
        </button>
        <button className="btn-primary" disabled={!start || pending || !!state?.ok}>
          {pending ? "Sending…" : "Submit"}
        </button>
      </div>
    </form>
  );
}
