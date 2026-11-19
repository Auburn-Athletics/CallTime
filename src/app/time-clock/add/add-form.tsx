"use client";

import { useActionState, useState } from "react";
import { addClockTime } from "@/app/actions";
import { PickCalendar } from "@/components/schedule-tools";
import { TimePicker } from "@/components/time-picker";
import { PersonSelect } from "@/components/person-select";
import { formatTime, isRepeatedTime } from "@/lib/time";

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

/**
 * An admin adding a clock-in (and clock-out) for someone who forgot. People scheduled on the clock-in date are at
 * the top of the employee list, and picking one fills in their shift's show type and position (Jake, 2026-11-03).
 * Every show type can be picked, since Linear and Football Videoboard crews clock in to track hours too.
 */
export function AddClockTimeForm({ people, scheduled, today }: { people: AddPerson[]; scheduled: ScheduledShift[]; today: string }) {
  const [state, action, pending] = useActionState(addClockTime, null);
  const [personId, setPersonId] = useState<number | "">("");
  const [showTypeId, setShowTypeId] = useState<number | "">("");
  const [positionId, setPositionId] = useState<number | "">("");
  const [inDay, setInDay] = useState(today);
  const [inTime, setInTime] = useState("09:00");
  const [outDay, setOutDay] = useState(today);
  const [outTime, setOutTime] = useState("17:00");
  const [onlyIn, setOnlyIn] = useState(false);

  const person = people.find((p) => p.id === personId);
  const showType = person?.showTypes.find((t) => t.id === showTypeId);
  const onDay = scheduled.filter((s) => s.day === inDay);
  const shiftOf = (id: number) => onDay.find((s) => s.personId === id);
  const working = people.filter((p) => shiftOf(p.id));
  const options = [
    ...working.map((p) => {
      const s = shiftOf(p.id)!;
      return { value: String(p.id), label: p.name, group: "Scheduled this day", hint: `${s.label} · ${formatTime(s.startsAt)}` };
    }),
    ...people.filter((p) => !shiftOf(p.id)).map((p) => ({ value: String(p.id), label: p.name, group: working.length ? "Everyone else" : undefined })),
  ];
  // Positions they're qualified for first, then the rest of the show type's.
  const positionChoices = showType ? [...showType.positions].sort((a, b) => Number(b.qualified) - Number(a.qualified)) : [];
  const outBeforeIn = !onlyIn && `${outDay}T${outTime}` <= `${inDay}T${inTime}`;

  return (
    <form action={action} className="card max-w-4xl space-y-6 p-5">
      <input type="hidden" name="clockIn" value={`${inDay}T${inTime}`} />
      {!onlyIn && <input type="hidden" name="clockOut" value={`${outDay}T${outTime}`} />}

      <label className="block max-w-sm text-sm">
        <span className="label">Employee</span>
        {onDay.length > 0 && <span className="mb-1 block text-xs text-slate-500">People scheduled on the clock-in date are at the top.</span>}
        <PersonSelect
          name="personId"
          required
          value={String(personId)}
          options={options}
          onChange={(v) => {
            setPersonId(v ? Number(v) : "");
            const s = v ? shiftOf(Number(v)) : undefined;
            setShowTypeId(s?.showTypeId ?? "");
            setPositionId(s?.showTypeId ? s.positionId : "");
          }}
        />
      </label>

      <div className="grid gap-6 md:grid-cols-[1fr_1fr_auto]">
        <div className="space-y-2">
          <p className="label">Clock in</p>
          <TimePicker value={inTime} onChange={setInTime} label="Clock in time" />
          <SecondPass name="clockInSecondPass" local={`${inDay} ${inTime}:00`} />
          <PickCalendar
            mode="day"
            value={inDay}
            onChange={(d) => {
              setInDay(d);
              setOutDay(d);
            }}
            label="Clock in date"
          />
        </div>
        <div className={`space-y-2 ${onlyIn ? "hidden" : ""}`}>
          <p className="label">Clock out</p>
          <TimePicker value={outTime} onChange={setOutTime} label="Clock out time" />
          {!onlyIn && <SecondPass name="clockOutSecondPass" local={`${outDay} ${outTime}:00`} />}
          <PickCalendar key={outDay} mode="day" value={outDay} onChange={setOutDay} label="Clock out date" />
        </div>
        <label className="flex items-start gap-2 text-sm font-medium md:pt-6">
          <input
            type="checkbox"
            name="onlyClockIn"
            className="mt-0.5 h-4 w-4 accent-brand"
            checked={onlyIn}
            onChange={(e) => setOnlyIn(e.target.checked)}
          />
          Only clock in
        </label>
      </div>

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

      {outBeforeIn && <p className="text-sm text-red-700">Clock out has to be after clock in.</p>}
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
