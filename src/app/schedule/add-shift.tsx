"use client";

import { useState, useTransition } from "react";
import { addPositionShifts } from "@/app/actions";
import { CrewPicker } from "@/components/crew-picker";
import { NewGameForm } from "@/components/new-game-form";
import type { ShowTypeWithPositions } from "@/lib/data";
import { formatDay, toDate, today } from "@/lib/time";
import { loadCrewPicker, type CrewPickerData } from "./picker-actions";

/** A game this week, and the positions the viewer may add to it ("all" for administrators). */
export type AddShiftGame = { id: number; title: string; day: string; label: string; positionIds: number[] | "all" };

/** The Game choice that starts a new game on the day instead. */
const NEW_GAME = 0;

/**
 * Add a shift straight from the schedule (Jake, 2026-10-13): pick one of the
 * day's games, the position and how many, then the crew picker opens on it.
 * "New game on this day" (Jake, 2026-10-14) opens the full New Game form for
 * that day instead, and a day with no game goes straight to it. `day` and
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
  /** Show types the viewer may add games for, for New game. */
  showTypes?: ShowTypeWithPositions[];
  days?: string[];
  day?: string;
  positionId?: number;
  /** The small + in a day cell, instead of the Add shift button. */
  compact?: boolean;
}) {
  const dayChoices = day ? [day] : days;
  const [pickedDay, setDay] = useState(day ?? games[0]?.day ?? (dayChoices.includes(today()) ? today() : dayChoices[0]));
  const choices = games.filter((g) => g.day === pickedDay);
  const [open, setOpen] = useState<false | "shift" | "game">(false);
  const [gameId, setGameId] = useState(choices[0]?.id ?? NEW_GAME);
  const [pos, setPos] = useState(positionId ?? 0);
  const [count, setCount] = useState(1);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<CrewPickerData | null>(null);
  const [pending, startTransition] = useTransition();
  if (!choices.length && !showTypes.length && (compact || !games.length)) return null;
  const game = choices.find((g) => g.id === gameId);
  const allowed = positions.filter((p) => !game || game.positionIds === "all" || game.positionIds.includes(p.id));
  // A new game starts with the show type that uses this row's position, when only one does.
  const usedBy = positionId ? showTypes.filter((t) => t.positions.some((p) => p.positionId === positionId)) : [];

  const pickDay = (d: string) => {
    setDay(d);
    setGameId(games.find((g) => g.day === d)?.id ?? NEW_GAME);
  };
  const begin = () => {
    setError("");
    // A day with no game to add to goes straight to New game.
    setOpen(choices.length ? "shift" : "game");
  };
  const submit = () =>
    startTransition(async () => {
      if (!game) return setOpen("game");
      setError("");
      const r = await addPositionShifts(game.id, pos, count);
      if (r.error) return setError(r.error);
      setOpen(false);
      setPicker(await loadCrewPicker(game.id, pos));
    });

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={begin}
          className="w-full rounded-md border border-dashed border-slate-300 py-0.5 text-xs font-medium text-slate-400 hover:border-brand hover:text-brand sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
          aria-label={`Add a ${positions.find((p) => p.id === positionId)?.name ?? ""} shift`}
        >
          +
        </button>
      ) : (
        <button type="button" onClick={() => setOpen("shift")} className="btn-secondary">
          + Add shift
        </button>
      )}
      {open === "shift" && (
        <Modal title="Add shift" close={() => setOpen(false)}>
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
              <select name="game" className="input" value={game ? gameId : NEW_GAME} onChange={(e) => setGameId(Number(e.target.value))}>
                {choices.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
                {showTypes.length > 0 && <option value={NEW_GAME}>New game on this day…</option>}
              </select>
            </label>
            {game ? (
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
            ) : (
              <p className="text-sm text-slate-600">Next you&apos;ll set up the game: show type, positions, call time and notes.</p>
            )}
            {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            {game && <p className="text-xs text-slate-500">After adding, pick who works it.</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={submit} disabled={(!!game && !allowed.some((p) => p.id === pos)) || pending} className="btn-primary">
              {!game ? "Next" : pending ? "Adding…" : "Add shift"}
            </button>
          </div>
        </Modal>
      )}
      {open === "game" && (
        <Modal title={`New game · ${formatDay(`${pickedDay} 00:00:00`)}`} close={() => setOpen(false)} wide>
          <NewGameForm
            day={pickedDay}
            showTypes={showTypes}
            allPositions={positions}
            initialShowTypeId={usedBy.length === 1 ? usedBy[0].id : undefined}
            onDone={() => setOpen(false)}
            onCancel={() => setOpen(false)}
          />
        </Modal>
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

function Modal({ title, close, wide, children }: { title: string; close: () => void; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3" onClick={(e) => e.target === e.currentTarget && close()}>
      <div
        role="dialog"
        aria-label={title}
        className={`flex max-h-[92vh] flex-col rounded-2xl bg-white shadow-xl ${wide ? "w-[min(48rem,100%)]" : "w-[min(26rem,100%)]"}`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
