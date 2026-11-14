"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { createEvent } from "@/app/actions";
import type { ShowTypeWithPositions } from "@/lib/data";
import { addedOnSelectGames, isTrainingType } from "@/lib/positions";
import { showColor } from "@/lib/show-colors";
import { addDays, toDate } from "@/lib/time";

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
  // Trainings (Jake, 2026-10-14): no game name, and a start and end time instead of call time and on air.
  const training = isTrainingType(showType);
  const noun = training ? "training" : "game";
  // A second crew on the same game, e.g. videoboard alongside broadcast. Its crew is listed after the first.
  const [second, setSecond] = useState(false);
  const [showTypeId2, setShowTypeId2] = useState<number | null>(null);
  const showType2 = second ? showTypes.find((t) => t.id === showTypeId2 && t.id !== showTypeId) : undefined;
  // Sports (Jake, 2026-10-29): a show type with sports (videoboard) asks which one, and its positions follow the sport.
  const [sportId, setSportId] = useState<number | null>(null);
  const [sportId2, setSportId2] = useState<number | null>(null);
  const sport = showType?.sports.find((x) => x.id === sportId);
  const sport2 = showType2?.sports.find((x) => x.id === sportId2);
  const needSport = !!showType?.sports.length && !sport;
  const needSport2 = !!showType2?.sports.length && !sport2;
  // The first crew's times; the second crew's follow them until changed.
  const [times, setTimes] = useState<Times>({ start: "17:00", onAir: "18:00", end: "21:00" });
  const [times2, setTimes2] = useState<Partial<Times>>({});
  const [gameDay, setGameDay] = useState(day);
  // Repeat on weekdays through a last day, like Availability (Jake, 2026-10-14). Trainings only: games don't repeat.
  const [repeat, setRepeat] = useState<number[]>([]);
  const [until, setUntil] = useState("");
  const count = training ? repeatCount(gameDay, repeat, until) : 1;
  const startRepeat = (days: number[]) => {
    setRepeat(days);
    if (days.length && !until) setUntil(addDays(gameDay, 28));
  };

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
            <input type="date" name="day" required value={gameDay} onChange={(e) => setGameDay(e.target.value)} className="input" />
          </label>
          <label>
            <span className="label">Show type</span>
            <select
              name="showTypeId"
              required
              value={showTypeId ?? ""}
              onChange={(e) => {
                setShowTypeId(Number(e.target.value) || null);
                setSportId(null);
              }}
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
          {showType && showType.sports.length > 0 && <SportSelect name="sport" showType={showType} value={sportId} onChange={setSportId} />}
          {showType2 && showType2.sports.length > 0 && <SportSelect name="sport2" showType={showType2} value={sportId2} onChange={setSportId2} />}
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
                onChange={(e) => {
                  setShowTypeId2(Number(e.target.value) || null);
                  setSportId2(null);
                }}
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
          {training ? (
            <input type="hidden" name="title" value={showType?.name ?? ""} />
          ) : (
            <label className="sm:col-span-2">
              <span className="label">Game</span>
              <input name="title" required placeholder="Football vs. Riverside" className="input" />
            </label>
          )}
        </div>
      </Step>

      <Step n={2} title="Positions needed">
        {showType ? (
          <div className="space-y-6">
            {/* Keyed by show type so switching resets the boxes to that show type's list. */}
            {needSport ? (
              <p className="text-sm text-slate-500">Choose the {showType.name} sport to see its positions.</p>
            ) : (
              <PositionPicker
                key={`${showType.id}-${sport?.id ?? ""}`}
                showType={showType}
                sport={sport}
                allPositions={allPositions}
                crew={showType2 ? 1 : undefined}
              />
            )}
            {showType2 &&
              (needSport2 ? (
                <p className="text-sm text-slate-500">Choose the {showType2.name} sport to see its positions.</p>
              ) : (
                <PositionPicker
                  key={`2-${showType2.id}-${sport2?.id ?? ""}`}
                  showType={showType2}
                  sport={sport2}
                  allPositions={allPositions}
                  crew={2}
                />
              ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">Choose a show type to see its positions.</p>
        )}
      </Step>

      <Step n={3} title={training ? "Time" : "Call Time"}>
        <div className="space-y-4">
          <TimeRow
            label={showType2 ? `${showType?.name} crew` : undefined}
            times={times}
            onChange={(t) => setTimes({ ...times, ...t })}
            startEnd={training}
          />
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
          {training ? "Shifts run from start to end." : "Crew shifts run from call time to end."}{" "}
          {showType2 ? "The second crew uses the first crew's times unless you change them. " : ""}You can change one person&apos;s times after.
        </p>
        {training && <Repeat day={gameDay} repeat={repeat} setRepeat={startRepeat} until={until} setUntil={setUntil} count={count} noun={noun} />}
      </Step>

      <Step n={4} title="Notes for the crew">
        <textarea
          name="notes"
          rows={4}
          placeholder={
            training
              ? "What the training covers, where, and anything to bring."
              : "Sport, opponent, venue, and any directions.\ne.g. Volleyball vs. Lakeview at University Arena. Park in Lot B, wear the department polo."
          }
          className="input"
        />
      </Step>

      <div className="flex gap-2 p-5">
        <button
          className="btn-primary"
          disabled={
            !showType ||
            (second && !showType2) ||
            needSport ||
            needSport2 ||
            saving ||
            count > MAX_REPEATS ||
            (training && repeat.length > 0 && !until)
          }
        >
          {saving ? "Creating…" : count > 1 ? `Create ${count} ${noun}s` : `Create ${noun}`}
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

const WEEKDAY_SHORT = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The most games one New Game can repeat into; the server allows the same. */
const MAX_REPEATS = 60;
const weekdayOf = (d: string) => toDate(d).getUTCDay();
/** A show type for trainings, by its name (like pay rules, which go by show type names). */

/** How many games: the first day, plus each picked weekday after it through `until`. */
function repeatCount(day: string, repeat: number[], until: string) {
  if (!repeat.length || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^\d{4}-\d{2}-\d{2}$/.test(until) || until < day) return 1;
  let n = 1;
  for (let d = addDays(day, 1); d <= until && n <= MAX_REPEATS; d = addDays(d, 1)) if (repeat.includes(weekdayOf(d))) n++;
  return n;
}

/** Repeat on weekdays through a last day, as on the Availability tab. Each repeat is its own game with the same crew needs. */
function Repeat({
  day,
  repeat,
  setRepeat,
  until,
  setUntil,
  count,
  noun,
}: {
  day: string;
  repeat: number[];
  setRepeat: (r: number[]) => void;
  until: string;
  setUntil: (u: string) => void;
  count: number;
  noun: string;
}) {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(day);
  const toggle = (d: number) => setRepeat(repeat.includes(d) ? repeat.filter((x) => x !== d) : [...repeat, d].sort());
  return (
    <fieldset className="mt-4">
      <legend className="label">Repeat on</legend>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAY_SHORT.map((w, i) => (
          <label
            key={i}
            className="flex h-9 w-10 cursor-pointer items-center justify-center rounded-lg border border-slate-300 text-sm font-medium has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-white"
          >
            <input
              type="checkbox"
              name="repeatDays"
              value={i}
              checked={repeat.includes(i)}
              onChange={() => toggle(i)}
              className="sr-only"
              aria-label={WEEKDAY_NAMES[i]}
            />
            {w}
          </label>
        ))}
      </div>
      {repeat.length ? (
        <div className="mt-2 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="label">Last day</span>
            <input type="date" name="untilDay" required min={day} value={until} onChange={(e) => setUntil(e.target.value)} className="input" />
          </label>
          <p className={`pb-2 text-xs ${count > MAX_REPEATS ? "text-red-700" : "text-slate-500"}`}>
            {count > MAX_REPEATS
              ? `That's more than ${MAX_REPEATS} ${noun}s. Pick an earlier last day.`
              : `Every ${repeat.map((d) => WEEKDAY_NAMES[d]).join(", ")}: ${count} ${count === 1 ? noun : `${noun}s`}, each with the same positions and times.`}
          </p>
        </div>
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          Does not repeat.
          {valid && (
            <button type="button" className="ml-1 font-medium text-brand hover:underline" onClick={() => setRepeat([weekdayOf(day)])}>
              Repeat every {WEEKDAY_NAMES[weekdayOf(day)]}
            </button>
          )}
        </p>
      )}
    </fieldset>
  );
}

/** Call time, on air and end for one crew. The second crew's fields end in "2". */
function TimeRow({
  label,
  suffix = "",
  times,
  onChange,
  reset,
  startEnd,
}: {
  label?: string;
  suffix?: string;
  times: Times;
  onChange: (t: Partial<Times>) => void;
  reset?: () => void;
  /** Just a start and end time (trainings): no on air, and the start is the call time. */
  startEnd?: boolean;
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
      <div className={`grid gap-3 sm:max-w-md ${startEnd ? "grid-cols-2" : "grid-cols-3"}`}>
        <label>
          <span className="label">{startEnd ? "Start time" : "Call time"}</span>
          <input
            type="time"
            name={`start${suffix}`}
            required
            value={times.start}
            onChange={(e) => onChange({ start: e.target.value })}
            className="input"
          />
        </label>
        {!startEnd && (
          <label>
            <span className="label">On air</span>
            <input type="time" name={`onAir${suffix}`} value={times.onAir} onChange={(e) => onChange({ onAir: e.target.value })} className="input" />
          </label>
        )}
        <label>
          <span className="label">{startEnd ? "End time" : "End"}</span>
          <input type="time" name={`end${suffix}`} required value={times.end} onChange={(e) => onChange({ end: e.target.value })} className="input" />
        </label>
      </div>
    </div>
  );
}

/** Which sport, for a show type whose crews differ by sport (videoboard). The sport is saved on the game. */
function SportSelect({
  name,
  showType,
  value,
  onChange,
}: {
  name: string;
  showType: ShowTypeWithPositions;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const picked = showType.sports.find((x) => x.id === value);
  return (
    <label>
      <span className="label">{showType.name} sport</span>
      <select required value={value ?? ""} onChange={(e) => onChange(Number(e.target.value) || null)} className="input">
        <option value="" disabled>
          Choose a sport
        </option>
        {showType.sports.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <input type="hidden" name={name} value={picked?.name ?? ""} />
    </label>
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
function PositionPicker({
  showType,
  sport,
  allPositions,
  crew,
}: {
  showType: ShowTypeWithPositions;
  sport?: ShowTypeWithPositions["sports"][number];
  allPositions: Position[];
  crew?: 1 | 2;
}) {
  const defaults = sport?.positions ?? showType.positions;
  const suffix = crew === 2 ? "2" : "";
  const [extra, setExtra] = useState<Position[]>([]);
  // Positions unchecked for this game.
  // A training show type starts with nothing checked: usually one training group at a time (Jake, 2026-10-14).
  // Observe and the like start unchecked too: they're added on select games.
  const [off, setOff] = useState<Set<number>>(
    () =>
      new Set(
        defaults
          .filter((p) => isTrainingType(showType) || addedOnSelectGames({ name: p.positionName, someGames: p.someGames }))
          .map((p) => p.positionId),
      ),
  );
  const listed = [...defaults.map((p) => ({ id: p.positionId, name: p.positionName, count: p.count })), ...extra.map((p) => ({ ...p, count: 1 }))];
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
        {sport
          ? `${showType.name} positions for ${sport.name}. Uncheck any this game doesn't need.`
          : showType.positions.length
            ? isTrainingType(showType)
              ? `${showType.name} groups. Check the ones you're scheduling.`
              : `${showType.name} positions. Uncheck any this game doesn't need.`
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
        on ? "border-brand bg-brand-light" : "border-slate-200 bg-white text-slate-500"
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
          className="w-14 rounded-md border border-slate-300 bg-white px-1 py-0.5 text-right text-sm text-slate-900 disabled:opacity-40"
          aria-label={`How many ${position.name}`}
        />
      </label>
    </li>
  );
}
