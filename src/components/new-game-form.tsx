"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createEvent } from "@/app/actions";
import type { ShowTypeWithPositions } from "@/lib/data";
import { showColor } from "@/lib/show-colors";

type Position = { id: number; name: string };

/**
 * New game, in the order a scheduler thinks about it: the day, the show
 * type, the positions that show type needs, the times, then notes for crew.
 */
export function NewGameForm({
  day,
  showTypes,
  allPositions,
  initialShowTypeId,
  onDone,
  onCancel,
}: {
  day: string;
  showTypes: ShowTypeWithPositions[];
  allPositions: Position[];
  initialShowTypeId?: number;
  /** In a pop-up on the schedule: stay there after creating instead of opening the game. */
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const [saving, startSaving] = useTransition();
  const [showTypeId, setShowTypeId] = useState<number | null>(initialShowTypeId ?? null);
  const showType = showTypes.find((t) => t.id === showTypeId);
  // A second crew on the same game, e.g. videoboard alongside broadcast. Its crew is listed after the first.
  const [second, setSecond] = useState(false);
  const [showTypeId2, setShowTypeId2] = useState<number | null>(null);
  const showType2 = second ? showTypes.find((t) => t.id === showTypeId2 && t.id !== showTypeId) : undefined;
  // The first crew's times; the second crew's follow them until changed.
  const [times, setTimes] = useState<Times>({ start: "17:00", onAir: "18:00", end: "21:00" });
  const [times2, setTimes2] = useState<Partial<Times>>({});

  return (
    <form
      action={
        onDone
          ? (form: FormData) =>
              startSaving(async () => {
                await createEvent(form);
                onDone();
              })
          : createEvent
      }
      className={onDone ? "divide-y divide-slate-100" : "card max-w-3xl divide-y divide-slate-100"}
    >
      {onDone && <input type="hidden" name="stay" value="1" />}
      <Step n={1} title="Day and show type">
        <div className="grid gap-4 sm:grid-cols-2">
          <label>
            <span className="label">Day</span>
            <input type="date" name="day" required defaultValue={day} className="input" />
          </label>
          <label>
            <span className="label">Show type</span>
            <select
              name="showTypeId"
              required
              value={showTypeId ?? ""}
              onChange={(e) => setShowTypeId(Number(e.target.value) || null)}
              className="input"
            >
              <option value="" disabled>
                Choose a show type
              </option>
              {showTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          {second ? (
            <label className="sm:col-start-2">
              <span className="flex items-baseline justify-between">
                <span className="label">Second show type</span>
                <button
                  type="button"
                  onClick={() => {
                    setSecond(false);
                    setShowTypeId2(null);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-red-700"
                >
                  Remove
                </button>
              </span>
              <select
                name="showTypeId2"
                required
                value={showTypeId2 ?? ""}
                onChange={(e) => setShowTypeId2(Number(e.target.value) || null)}
                className="input"
              >
                <option value="" disabled>
                  Choose a second show type
                </option>
                {showTypes
                  .filter((t) => t.id !== showTypeId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
              </select>
            </label>
          ) : (
            showTypes.length > 1 && (
              <button
                type="button"
                onClick={() => setSecond(true)}
                className="justify-self-start text-sm font-medium text-brand hover:underline sm:col-start-2"
              >
                + Add a second show type
              </button>
            )
          )}
          <label className="sm:col-span-2">
            <span className="label">Game</span>
            <input name="title" required placeholder="Football vs. Georgia" className="input" />
          </label>
        </div>
      </Step>

      <Step n={2} title="Positions needed">
        {showType ? (
          <div className="space-y-6">
            {/* Keyed by show type so switching resets the boxes to that show type's list. */}
            <PositionPicker key={showType.id} showType={showType} allPositions={allPositions} crew={showType2 ? 1 : undefined} />
            {showType2 && <PositionPicker key={`2-${showType2.id}`} showType={showType2} allPositions={allPositions} crew={2} />}
          </div>
        ) : (
          <p className="text-sm text-slate-500">Choose a show type to see its positions.</p>
        )}
      </Step>

      <Step n={3} title="Call Time">
        <div className="space-y-4">
          <TimeRow label={showType2 ? `${showType?.name} crew` : undefined} times={times} onChange={(t) => setTimes({ ...times, ...t })} />
          {showType2 && (
            <TimeRow
              label={`${showType2.name} crew`}
              suffix="2"
              times={{ ...times, ...times2 }}
              onChange={(t) => setTimes2({ ...times2, ...t })}
              reset={Object.keys(times2).length ? () => setTimes2({}) : undefined}
            />
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Crew shifts run from call time to end. {showType2 ? "The second crew uses the first crew's times unless you change them. " : ""}You can
          change one person&apos;s times after.
        </p>
      </Step>

      <Step n={4} title="Notes for the crew">
        <textarea
          name="notes"
          rows={4}
          placeholder={"Sport, opponent, venue, and any directions.\ne.g. Volleyball vs. Florida at Neville Arena. Park in Lot B, wear Auburn polo."}
          className="input"
        />
      </Step>

      <div className="flex gap-2 p-5">
        <button className="btn-primary" disabled={!showType || (second && !showType2) || saving}>
          {saving ? "Creating…" : "Create game"}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="btn-secondary">
            Cancel
          </button>
        ) : (
          <Link href={`/schedule?view=day&date=${day}`} className="btn-secondary">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}

type Times = { start: string; onAir: string; end: string };

/** Call time, on air and end for one crew. The second crew's fields end in "2". */
function TimeRow({
  label,
  suffix = "",
  times,
  onChange,
  reset,
}: {
  label?: string;
  suffix?: string;
  times: Times;
  onChange: (t: Partial<Times>) => void;
  reset?: () => void;
}) {
  return (
    <div>
      {label && (
        <p className="mb-1 flex items-center gap-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {label}
          {reset && (
            <button type="button" onClick={reset} className="text-xs font-medium tracking-normal text-brand normal-case hover:underline">
              Use first crew&apos;s times
            </button>
          )}
        </p>
      )}
      <div className="grid grid-cols-3 gap-3 sm:max-w-md">
        <label>
          <span className="label">Call time</span>
          <input
            type="time"
            name={`start${suffix}`}
            required
            value={times.start}
            onChange={(e) => onChange({ start: e.target.value })}
            className="input"
          />
        </label>
        <label>
          <span className="label">On air</span>
          <input type="time" name={`onAir${suffix}`} value={times.onAir} onChange={(e) => onChange({ onAir: e.target.value })} className="input" />
        </label>
        <label>
          <span className="label">End</span>
          <input type="time" name={`end${suffix}`} required value={times.end} onChange={(e) => onChange({ end: e.target.value })} className="input" />
        </label>
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** One crew's positions. `crew` is 1 or 2 when the game has two show types; the second crew's fields end in "2". */
function PositionPicker({ showType, allPositions, crew }: { showType: ShowTypeWithPositions; allPositions: Position[]; crew?: 1 | 2 }) {
  const suffix = crew === 2 ? "2" : "";
  const [extra, setExtra] = useState<Position[]>([]);
  // Positions unchecked for this game.
  const [off, setOff] = useState<Set<number>>(new Set());
  const listed = [
    ...showType.positions.map((p) => ({ id: p.positionId, name: p.positionName, count: p.count })),
    ...extra.map((p) => ({ ...p, count: 1 })),
  ];
  const others = allPositions.filter((p) => !listed.some((l) => l.id === p.id));
  const allOff = listed.length > 0 && listed.every((p) => off.has(p.id));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        {crew && (
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            {crew === 1 ? "First crew (listed first)" : "Second crew (listed after)"}
          </p>
        )}
        {listed.length > 0 && (
          <button
            type="button"
            onClick={() => setOff(allOff ? new Set() : new Set(listed.map((p) => p.id)))}
            className="ml-auto text-sm font-medium text-brand hover:underline"
          >
            {allOff ? "Select all" : "Deselect all"}
          </button>
        )}
      </div>
      <p className="mb-3 flex items-center gap-2 text-sm text-slate-600">
        <span className={`h-2 w-2 rounded-full ${showColor(showType.color).dot}`} />
        {showType.positions.length
          ? `${showType.name} positions. Uncheck any this game doesn't need.`
          : `${showType.name} has no positions set up yet. Add them below, or set defaults under Staff › Show Types.`}
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {listed.map((p) => (
          <PositionRow
            key={p.id}
            position={p}
            suffix={suffix}
            on={!off.has(p.id)}
            setOn={(on) =>
              setOff((o) => {
                const next = new Set(o);
                if (on) next.delete(p.id);
                else next.add(p.id);
                return next;
              })
            }
          />
        ))}
      </ul>
      {others.length > 0 && (
        <select
          className="input mt-3 w-auto"
          value=""
          aria-label="Add another position"
          onChange={(e) => {
            const pick = others.find((p) => p.id === Number(e.target.value));
            if (pick) setExtra((x) => [...x, pick]);
          }}
        >
          <option value="">+ Add another position</option>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function PositionRow({
  position,
  suffix,
  on,
  setOn,
}: {
  position: { id: number; name: string; count: number };
  suffix: string;
  on: boolean;
  setOn: (on: boolean) => void;
}) {
  return (
    <li
      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${
        on ? "border-brand bg-brand-light" : "border-slate-200 bg-white text-slate-400"
      }`}
    >
      <label className="flex flex-1 cursor-pointer items-center gap-2">
        <input type="checkbox" name={`pos${suffix}-${position.id}`} checked={on} onChange={(e) => setOn(e.target.checked)} className="accent-brand" />
        {position.name}
      </label>
      <label className="flex items-center gap-1 text-xs text-slate-500">
        ×
        <input
          type="number"
          name={`count${suffix}-${position.id}`}
          min={1}
          max={30}
          defaultValue={position.count}
          disabled={!on}
          className="w-14 rounded border border-slate-300 bg-white px-1 py-0.5 text-right text-sm text-slate-900 disabled:opacity-40"
          aria-label={`How many ${position.name}`}
        />
      </label>
    </li>
  );
}
