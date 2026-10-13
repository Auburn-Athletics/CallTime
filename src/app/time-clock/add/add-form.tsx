"use client";

import { useActionState, useState } from "react";
import { addClockTime } from "@/app/actions";
import { PickCalendar } from "@/components/schedule-tools";
import { TimePicker } from "@/components/time-picker";

export type AddPerson = {
  id: number;
  name: string;
  showTypes: { id: number; name: string; positions: { id: number; name: string }[] }[];
};

/**
 * An admin adding a clock-in (and clock-out) for someone who forgot. Only the
 * show types and positions that person is set up for can be picked.
 */
export function AddClockTimeForm({ people, today }: { people: AddPerson[]; today: string }) {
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
  const outBeforeIn = !onlyIn && `${outDay}T${outTime}` <= `${inDay}T${inTime}`;

  return (
    <form action={action} className="card max-w-4xl space-y-6 p-5">
      <input type="hidden" name="clockIn" value={`${inDay}T${inTime}`} />
      {!onlyIn && <input type="hidden" name="clockOut" value={`${outDay}T${outTime}`} />}

      <label className="block max-w-sm text-sm">
        <span className="label">Employee</span>
        <select
          name="personId"
          className="input"
          required
          value={personId}
          onChange={(e) => {
            setPersonId(e.target.value ? Number(e.target.value) : "");
            setShowTypeId("");
            setPositionId("");
          }}
        >
          <option value="">Pick an employee</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <div className="grid gap-6 md:grid-cols-[1fr_1fr_auto]">
        <div className="space-y-2">
          <p className="label">Clock in</p>
          <TimePicker value={inTime} onChange={setInTime} label="Clock in time" />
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
          <PickCalendar key={outDay} mode="day" value={outDay} onChange={setOutDay} label="Clock out date" />
        </div>
        <label className="flex items-start gap-2 text-sm font-medium md:pt-6">
          <input type="checkbox" name="onlyClockIn" className="mt-0.5 h-4 w-4 accent-brand" checked={onlyIn} onChange={(e) => setOnlyIn(e.target.checked)} />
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
          {person && person.showTypes.length === 0 && (
            <span className="mt-1 block text-xs text-amber-700">They aren&rsquo;t approved for any show types yet. Set that on their staff page.</span>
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
            {showType?.positions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {showType && showType.positions.length === 0 && (
            <span className="mt-1 block text-xs text-amber-700">They aren&rsquo;t qualified for any {showType.name} positions.</span>
          )}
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
        {pending ? "Adding…" : "Add clock time"}
      </button>
    </form>
  );
}
