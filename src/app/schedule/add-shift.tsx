"use client";

import { useState, useTransition } from "react";
import { addPositionShifts } from "@/app/actions";
import { CrewPicker } from "@/components/crew-picker";
import { loadCrewPicker, type CrewPickerData } from "./picker-actions";

/** A game this week, and the positions the viewer may add to it ("all" for administrators). */
export type AddShiftGame = { id: number; title: string; day: string; label: string; positionIds: number[] | "all" };

/**
 * Add a shift for a position on a game straight from the schedule, when one was
 * forgotten (Jake, 2026-10-13): pick the game, the position and how many, then
 * the crew picker opens on it. `day` and `positionId` preset the choices, as
 * from the + in a Positions view cell.
 */
export function AddShift({
  games,
  positions,
  day,
  positionId,
  compact,
}: {
  games: AddShiftGame[];
  positions: { id: number; name: string }[];
  day?: string;
  positionId?: number;
  /** The small + in a day cell, instead of the Add shift button. */
  compact?: boolean;
}) {
  const choices = day ? games.filter((g) => g.day === day) : games;
  const [open, setOpen] = useState(false);
  const [gameId, setGameId] = useState(choices[0]?.id ?? 0);
  const [pos, setPos] = useState(positionId ?? 0);
  const [count, setCount] = useState(1);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<CrewPickerData | null>(null);
  const [pending, start] = useTransition();
  if (!choices.length) return null;
  const game = choices.find((g) => g.id === gameId);
  const allowed = positions.filter((p) => !game || game.positionIds === "all" || game.positionIds.includes(p.id));

  const submit = () =>
    start(async () => {
      setError("");
      const r = await addPositionShifts(gameId, pos, count);
      if (r.error) return setError(r.error);
      setOpen(false);
      setPicker(await loadCrewPicker(gameId, pos));
    });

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
              <label className="block text-sm">
                <span className="label">Game</span>
                <select name="game" className="input" value={gameId} onChange={(e) => setGameId(Number(e.target.value))}>
                  {choices.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </label>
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
              <button type="button" onClick={submit} disabled={!gameId || !allowed.some((p) => p.id === pos) || pending} className="btn-primary">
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
