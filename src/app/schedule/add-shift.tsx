"use client";

import { useState, useTransition } from "react";
import { toDate, today } from "@/lib/time";
import { addGameWithShift, addPositionShifts } from "@/app/actions";
import { CrewPicker } from "@/components/crew-picker";
import { loadCrewPicker, type CrewPickerData } from "./picker-actions";

/** A game this week, and the positions the viewer may add to it ("all" for administrators). */
export type AddShiftGame = { id: number; title: string; day: string; label: string; positionIds: number[] | "all" };
/** A show type the viewer may add games for, and the positions it uses (none set means all). */
export type AddShiftShowType = { id: number; name: string; positionIds: number[] };

/** The Game choice that makes a new game on the day instead. */
const NEW_GAME = 0;

/**
 * Add a shift for a position straight from the schedule, when one was
 * forgotten (Jake, 2026-10-13): pick the game, the position and how many, then
 * the crew picker opens on it. On a day with no game (Jake, 2026-10-14) it
 * makes a new game that day with a name, show type and times. `day` and
 * `positionId` preset the choices, as from the + in a Positions view cell;
 * without `day`, `days` offers the week's days.
 */
export function AddShift({
  games,
  positions,
  showTypes = [],
  days = [],
  day,
  positionId,
  compact,
}: {
  games: AddShiftGame[];
  positions: { id: number; name: string }[];
  /** Show types the viewer may add games for, for a day with no game. */
  showTypes?: AddShiftShowType[];
  days?: string[];
  day?: string;
  positionId?: number;
  /** The small + in a day cell, instead of the Add shift button. */
  compact?: boolean;
}) {
  const dayChoices = day ? [day] : days;
  const firstDay = day ?? games[0]?.day ?? (dayChoices.includes(today()) ? today() : dayChoices[0]);
  const [pickedDay, setDay] = useState(firstDay);
  const choices = games.filter((g) => g.day === pickedDay);
  const [open, setOpen] = useState(false);
  const [gameId, setGameId] = useState(choices[0]?.id ?? NEW_GAME);
  const [pos, setPos] = useState(positionId ?? 0);
  const [count, setCount] = useState(1);
  const [title, setTitle] = useState("");
  const [typeId, setTypeId] = useState(0);
  const [start, setStart] = useState("17:00");
  const [end, setEnd] = useState("21:00");
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<CrewPickerData | null>(null);
  const [pending, startTransition] = useTransition();
  if (!games.length && !showTypes.length) return null;
  if (!dayChoices.length && !day) return null;
  const isNew = gameId === NEW_GAME || !choices.some((g) => g.id === gameId);
  const game = isNew ? undefined : choices.find((g) => g.id === gameId);
  // A new game's show type: one that uses the position, if one is picked.
  const usesPos = (t: AddShiftShowType, p: number) => !t.positionIds.length || t.positionIds.includes(p);
  const types = pos ? showTypes.filter((t) => usesPos(t, pos)) : showTypes;
  const type = types.find((t) => t.id === typeId) ?? types[0];
  const allowed = positions.filter((p) => (isNew ? !type || usesPos(type, p.id) : game!.positionIds === "all" || game!.positionIds.includes(p.id)));
  // A day cell's + needs a game that day, or a show type for a new one.
  if (compact && !choices.length && !types.length) return null;
  const pickDay = (d: string) => {
    setDay(d);
    setGameId(games.find((g) => g.day === d)?.id ?? NEW_GAME);
  };

  const submit = () =>
    startTransition(async () => {
      setError("");
      let eventId = gameId;
      if (isNew) {
        if (!type) return setError("You can't add games for a show type that uses this position. Ask an administrator.");
        const r = await addGameWithShift({ day: pickedDay, title, showTypeId: type.id, positionId: pos, count, start, end });
        if ("error" in r) return setError(r.error ?? "");
        eventId = r.eventId;
      } else {
        const r = await addPositionShifts(gameId, pos, count);
        if (r.error) return setError(r.error);
      }
      setOpen(false);
      setTitle("");
      setPicker(await loadCrewPicker(eventId, pos));
    });
  const ready = allowed.some((p) => p.id === pos) && (!isNew || (!!type && !!title.trim()));

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full rounded-md border border-dashed border-slate-300 py-0.5 text-xs font-medium text-slate-400 hover:border-brand hover:text-brand sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
          aria-label={`Add a ${positions.find((p) => p.id === positionId)?.name ?? ""} shift`}
        >
          +
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary">
          + Add shift
        </button>
      )}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3"
          onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div role="dialog" aria-label="Add shift" className="w-[min(26rem,100%)] rounded-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold">Add shift</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                ✕
              </button>
            </div>
            <div className="space-y-4 p-5">
              {!day && dayChoices.length > 1 && (
                <label className="block text-sm">
                  <span className="label">Day</span>
                  <select name="day" className="input" value={pickedDay} onChange={(e) => pickDay(e.target.value)}>
                    {dayChoices.map((d) => (
                      <option key={d} value={d}>
                        {toDate(d).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-sm">
                <span className="label">Game</span>
                <select name="game" className="input" value={isNew ? NEW_GAME : gameId} onChange={(e) => setGameId(Number(e.target.value))}>
                  {choices.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                  {showTypes.length > 0 && <option value={NEW_GAME}>New game on this day</option>}
                </select>
              </label>
              {isNew && (
                <div className="space-y-4 rounded-xl bg-slate-50 p-3">
                  <label className="block text-sm">
                    <span className="label">Game name</span>
                    <input
                      name="title"
                      className="input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Volleyball vs. Florida"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="label">Show type</span>
                    <select name="showType" className="input" value={type?.id ?? ""} onChange={(e) => setTypeId(Number(e.target.value))}>
                      {!types.length && <option value="">No show type you schedule uses this position</option>}
                      {types.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm">
                      <span className="label">Call time</span>
                      <input name="start" type="time" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
                    </label>
                    <label className="block text-sm">
                      <span className="label">End</span>
                      <input name="end" type="time" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />
                    </label>
                  </div>
                </div>
              )}
              <div className="flex gap-3">
                <label className="block min-w-0 flex-1 text-sm">
                  <span className="label">Position</span>
                  <select name="position" className="input" value={pos || ""} onChange={(e) => setPos(Number(e.target.value))}>
                    <option value="" disabled>
                      Pick a position
                    </option>
                    {allowed.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block w-24 text-sm">
                  <span className="label">How many</span>
                  <input
                    name="count"
                    type="number"
                    min={1}
                    max={30}
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))}
                    className="input"
                  />
                </label>
              </div>
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <p className="text-xs text-slate-500">After adding, pick who works it.</p>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
              <button type="button" onClick={() => setOpen(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="button" onClick={submit} disabled={!ready || pending} className="btn-primary">
                {pending ? "Adding…" : "Add shift"}
              </button>
            </div>
          </div>
        </div>
      )}
      {picker && (
        <CrewPicker
          eventId={picker.eventId}
          positionId={picker.positionId}
          positionName={picker.positionName}
          gameTitle={picker.title}
          needed={picker.needed}
          eligible={picker.eligible}
          assignedIds={picker.assignedIds}
          openCount={picker.openCount}
          hours={picker.hours}
          canPublish={picker.canPublish}
          callTime={picker.callTime}
          endTime={picker.endTime}
          autoOpen
          onClose={() => setPicker(null)}
        />
      )}
    </>
  );
}
