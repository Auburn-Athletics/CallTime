"use client";

import { useActionState, useState } from "react";
import { addClockTime } from "@/app/actions";
import { TimePicker } from "@/components/time-picker";
import { PersonSelect } from "@/components/person-select";
import { addDays, formatDay, formatTime, isRepeatedTime } from "@/lib/time";

export type AddPerson = {
  id: number;
  name: string;
  showTypes: { id: number; name: string; approved: boolean; positions: { id: number; name: string; qualified: boolean }[] }[];
};

export type ScheduledShift = {
  personId: number;
  day: string;
  showTypeId: number | null;
  positionId: number;
  label: string;
  startsAt: string;
  endsAt: string;
};

/** How far back the shift list for the picked employee goes, and how many it shows. */
const RECENT_DAYS = 14;
const SHIFTS_SHOWN = 8;

/**
 * An admin adding a clock-in (and clock-out) for someone who forgot. Pick the employee, then one of their recent
 * shifts, and the date, times, show type and position fill in (review, Jake 2026-11-26; it used to be two full month
 * calendars). The clock-out date follows the clock-in date unless Ends the next day is checked. Every show type can
 * be picked, since Linear and Football Videoboard crews clock in to track hours too.
 */
export function AddClockTimeForm({ people, scheduled, today }: { people: AddPerson[]; scheduled: ScheduledShift[]; today: string }) {
  const [state, action, pending] = useActionState(addClockTime, null);
  const [personId, setPersonId] = useState<number | "">("");
  const [shiftKey, setShiftKey] = useState("");
  const [showTypeId, setShowTypeId] = useState<number | "">("");
  const [positionId, setPositionId] = useState<number | "">("");
  const [inDay, setInDay] = useState(today);
  const [inTime, setInTime] = useState("09:00");
  const [nextDay, setNextDay] = useState(false);
  const [outTime, setOutTime] = useState("17:00");
  const [onlyIn, setOnlyIn] = useState(false);
  const outDay = nextDay ? addDays(inDay, 1) : inDay;

  const person = people.find((p) => p.id === personId);
  const showType = person?.showTypes.find((t) => t.id === showTypeId);
  // People who worked in the last few days first, since they're the ones most likely to have forgotten.
  const recentFrom = addDays(today, -3);
  const recent = new Map<number, ScheduledShift>();
  for (const s of scheduled)
    if (s.day >= recentFrom && s.day <= today && (recent.get(s.personId)?.startsAt ?? "") < s.startsAt) recent.set(s.personId, s);
  const options = [
    ...people
      .filter((p) => recent.has(p.id))
      .map((p) => {
        const s = recent.get(p.id)!;
        return { value: String(p.id), label: p.name, group: "Worked in the last 3 days", hint: `${s.label} · ${formatDay(s.startsAt)}` };
      }),
    ...people.filter((p) => !recent.has(p.id)).map((p) => ({ value: String(p.id), label: p.name, group: recent.size ? "Everyone else" : undefined })),
  ];
  // Their shifts from the last two weeks through tomorrow, newest first.
  const theirShifts = scheduled
    .filter((s) => s.personId === personId && s.day >= addDays(today, -RECENT_DAYS) && s.day <= addDays(today, 1))
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
    .slice(0, SHIFTS_SHOWN);
  const keyOf = (s: ScheduledShift) => `${s.startsAt}|${s.positionId}|${s.showTypeId}`;
  const pickShift = (s: ScheduledShift | undefined) => {
    setShiftKey(s ? keyOf(s) : "");
    if (!s) return;
    setInDay(s.day);
    setInTime(s.startsAt.slice(11, 16));
    setOutTime(s.endsAt.slice(11, 16));
    setNextDay(s.endsAt.slice(0, 10) > s.day);
    setShowTypeId(s.showTypeId ?? "");
    setPositionId(s.showTypeId ? s.positionId : "");
  };
  // Positions they're qualified for first, then the rest of the show type's.
  const positionChoices = showType ? [...showType.positions].sort((a, b) => Number(b.qualified) - Number(a.qualified)) : [];
  const outBeforeIn = !onlyIn && `${outDay}T${outTime}` <= `${inDay}T${inTime}`;

  return (
    <form action={action} className="card max-w-4xl space-y-6 p-4 sm:p-6">
      <input type="hidden" name="clockIn" value={`${inDay}T${inTime}`} />
      {!onlyIn && <input type="hidden" name="clockOut" value={`${outDay}T${outTime}`} />}

      <label className="block max-w-sm text-sm">
        <span className="label">Employee</span>
        <PersonSelect
          name="personId"
          required
          value={String(personId)}
          options={options}
          onChange={(v) => {
            setPersonId(v ? Number(v) : "");
            const latest = scheduled
              .filter((s) => s.personId === Number(v) && s.day <= today)
              .sort((x, y) => y.startsAt.localeCompare(x.startsAt))[0];
            if (latest && latest.day >= recentFrom) pickShift(latest);
            else {
              setShiftKey("");
              setShowTypeId("");
              setPositionId("");
            }
          }}
        />
      </label>

      {person && (
        <fieldset>
          <legend className="label">Shift</legend>
          {theirShifts.length ? (
            <span className="mb-2 block text-xs text-slate-500">Pick the shift they forgot to clock in for, and its times fill in.</span>
          ) : (
            <span className="mb-2 block text-xs text-slate-500">
              {person.name.split(", ").reverse().join(" ")} has no shifts in the last two weeks. Fill in the times below.
            </span>
          )}
          <div className="flex flex-wrap gap-2">
            {theirShifts.map((s) => {
              const on = shiftKey === keyOf(s);
              return (
                <button
                  key={keyOf(s)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pickShift(s)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm ${on ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-slate-200 hover:bg-slate-50"}`}
                >
                  <span className="block font-medium">{s.label}</span>
                  <span className="time block text-xs text-slate-500">
                    {formatDay(s.startsAt)} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              aria-pressed={!shiftKey}
              onClick={() => pickShift(undefined)}
              className={`rounded-xl border px-3 py-2 text-left text-sm ${!shiftKey ? "border-brand bg-brand/5 ring-1 ring-brand" : "border-slate-200 hover:bg-slate-50"}`}
            >
              <span className="block font-medium">Not on the schedule</span>
              <span className="block text-xs text-slate-500">Type the date and times</span>
            </button>
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <label className="block text-sm">
          <span className="label">Date</span>
          <input
            type="date"
            className="input w-44"
            required
            max={addDays(today, 1)}
            value={inDay}
            onChange={(e) => {
              if (!e.target.value) return;
              setInDay(e.target.value);
              setShiftKey("");
            }}
          />
        </label>
        <div className="space-y-1">
          <p className="label">Clock in</p>
          <TimePicker value={inTime} onChange={setInTime} label="Clock in time" />
          <SecondPass name="clockInSecondPass" local={`${inDay} ${inTime}:00`} />
        </div>
        <div className={`space-y-1 ${onlyIn ? "hidden" : ""}`}>
          <p className="label">Clock out</p>
          <TimePicker value={outTime} onChange={setOutTime} label="Clock out time" />
          {!onlyIn && <SecondPass name="clockOutSecondPass" local={`${outDay} ${outTime}:00`} />}
        </div>
        <div className="space-y-2 pb-1 text-sm font-medium">
          {!onlyIn && (
            <label className="flex items-center gap-2">
              <input type="checkbox" className="h-4 w-4 accent-brand" checked={nextDay} onChange={(e) => setNextDay(e.target.checked)} />
              Ends the Next Day
            </label>
          )}
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="onlyClockIn"
              className="h-4 w-4 accent-brand"
              checked={onlyIn}
              onChange={(e) => setOnlyIn(e.target.checked)}
            />
            Only clock in
          </label>
        </div>
      </div>
      {!onlyIn && nextDay && (
        <p className="-mt-3 text-xs text-slate-500">
          Clock out on <span className="time">{formatDay(`${outDay} 00:00:00`)}</span>.
        </p>
      )}

      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="label">Show type</span>
          <select
            name="showTypeId"
            className="input"
            required
            disabled={!person}
            value={showTypeId}
            onChange={(e) => {
              setShowTypeId(e.target.value ? Number(e.target.value) : "");
              setPositionId("");
            }}
          >
            <option value="">{person ? "Pick a show type" : "Pick an employee first"}</option>
            {person?.showTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          {person && showType && !showType.approved && (
            <span className="mt-1 block text-xs text-slate-500">They aren&rsquo;t set up for {showType.name}; the time is still added.</span>
          )}
        </label>
        <label className="block text-sm">
          <span className="label">Position</span>
          <select
            name="positionId"
            className="input"
            required
            disabled={!showType}
            value={positionId}
            onChange={(e) => setPositionId(e.target.value ? Number(e.target.value) : "")}
          >
            <option value="">{showType ? "Pick a position" : "Pick a show type first"}</option>
            {positionChoices.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.qualified ? "" : " (not qualified)"}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-sm">
        <span className="label">Notes</span>
        <textarea name="notes" rows={3} className="input" placeholder="Why the time was added, e.g. forgot to clock in at the game" />
      </label>

      {outBeforeIn && (
        <p className="text-sm text-red-700">
          Clock out has to be after clock in.{nextDay ? "" : " If they worked past midnight, check Ends the Next Day."}
        </p>
      )}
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

      <button className="btn-primary" disabled={pending || !positionId || outBeforeIn}>
        {pending ? "Adding…" : "Add Clock Time"}
      </button>
    </form>
  );
}

/**
 * On the night clocks fall back, 1:00 to 2:00 AM happens twice (security review, 2026-11-18). A time in that hour is
 * read as the first time through unless this is checked.
 */
function SecondPass({ name, local }: { name: string; local: string }) {
  if (!isRepeatedTime(local)) return null;
  return (
    <label className="flex items-start gap-2 text-xs text-amber-800">
      <input type="checkbox" name={name} className="mt-0.5 h-4 w-4 accent-brand" />
      Clocks fell back this night, so this time happened twice. Check if it was the second time, after the change.
    </label>
  );
}
