"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { addPositionShifts } from "@/app/actions";
import { CrewPicker } from "@/components/crew-picker";
import { NewGameForm } from "@/components/new-game-form";
import type { ShowTypeWithPositions } from "@/lib/data";
import { isClockInType, isStaffShiftType } from "@/lib/positions";
import { today } from "@/lib/time";
import { loadCrewPicker, type CrewPickerData } from "./picker-actions";
import { XIcon } from "@/components/ui";

/** A game this week, and the positions the viewer may add to it ("all" for administrators). */
export type AddShiftGame = { id: number; title: string; day: string; label: string; showTypeId: number | null; positionIds: number[] | "all" };

/** The Game choice that starts a new game on the day instead. */
const NEW_GAME = 0;

/**
 * Add a shift straight from the schedule (Jake, 2026-10-13): pick one of the
 * day's games, the position and how many, then the crew picker opens on it.
 * "New game on this day" (Jake, 2026-10-14) opens the full New Game form for
 * that day instead, and a day with no game goes straight to it. `day` and
 * `positionId` preset the choices, as from the + in a Positions view cell.
 * The + Add Game button (no `day`) goes straight to New game (Jake,
 * 2026-10-14), on today if it's in `days`, else the first of them.
 */
export function AddShift({
  games,
  positions,
  showTypes = [],
  days = [],
  day,
  positionId,
  showTypeId,
  compact,
  primary,
  trainingOnly: trainingOnlyProp,
  clockIn,
}: {
  games: AddShiftGame[];
  positions: { id: number; name: string }[];
  /** Show types the viewer may add games for, for New game. */
  showTypes?: ShowTypeWithPositions[];
  days?: string[];
  day?: string;
  positionId?: number;
  /** The show type a new game starts on, as from a show type section of the Positions view. */
  showTypeId?: number;
  /** The small + in a day cell, instead of the Add shift button. */
  compact?: boolean;
  /** The Add shift button in the Schedule header, in the main button style. */
  primary?: boolean;
  /** Schedulers add trainings only (Nov 30 list, Jake): the button says so, and the window offers just trainings. */
  trainingOnly?: boolean;
  /** Full-Time Staff's Add Office Hours - CLOCK IN button (Dec 1 list, Jake): the same window, starting on a clock-in show type. */
  clockIn?: boolean;
}) {
  const trainingOnly = trainingOnlyProp ?? (showTypes.length > 0 && !showTypes.some((t) => !isStaffShiftType(t)));
  // The + Add Game button starts a game on today, or the first day showing.
  const [pickedDay] = useState(day ?? (days.includes(today()) ? today() : days[0]));
  const choices = games.filter((g) => g.day === pickedDay);
  const [open, setOpen] = useState<false | "shift" | "game">(false);
  const [gameId, setGameId] = useState(choices[0]?.id ?? NEW_GAME);
  const [pos, setPos] = useState(positionId ?? 0);
  const [count, setCount] = useState(1);
  const [error, setError] = useState("");
  const [picker, setPicker] = useState<CrewPickerData | null>(null);
  const [pending, startTransition] = useTransition();
  if (!choices.length && !showTypes.length) return null;
  if (!compact && !showTypes.length) return null;
  const game = choices.find((g) => g.id === gameId);
  const allowed = positions.filter((p) => !game || game.positionIds === "all" || game.positionIds.includes(p.id));
  // A new game starts with the show type that uses this row's position, when only one does.
  const usedBy = positionId ? showTypes.filter((t) => t.positions.some((p) => p.positionId === positionId)) : [];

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
          // On wider screens the + floats in the cell's corner instead of taking a line of its own (review, Jake 2026-11-26).
          // Dec 13 list, Jake: it was 24 by 22 pixels. Now 32 by 32 with a mouse and 44 by 44 on touch screens (WCAG 2.2 AA asks 24 at least).
          className="min-h-11 w-full rounded-md border border-dashed border-slate-300 text-sm font-medium text-slate-500 hover:border-brand hover:text-brand sm:absolute sm:right-1 sm:bottom-1 sm:h-8 sm:min-h-8 sm:w-8 sm:bg-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 pointer-coarse:h-11 pointer-coarse:min-h-11 pointer-coarse:w-11 pointer-coarse:opacity-100"
          aria-label={`Add a ${positions.find((p) => p.id === positionId)?.name ?? ""} shift`}
        >
          +
        </button>
      ) : (
        <button type="button" onClick={() => setOpen("game")} className={primary ? "btn-primary" : "btn-secondary"}>
          {clockIn ? "+ Add Office Hours - CLOCK IN" : trainingOnly ? "+ Add Training" : "+ Add Game"}
        </button>
      )}
      {open === "shift" && (
        <Modal title="Add Shift" close={() => setOpen(false)}>
          <div className="space-y-4 p-4 sm:p-6">
            <label className="block text-sm">
              <span className="label">Game</span>
              <select name="game" className="input" value={game ? gameId : NEW_GAME} onChange={(e) => setGameId(Number(e.target.value))}>
                {choices.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
                {showTypes.length > 0 && <option value={NEW_GAME}>{trainingOnly ? "New training on this day…" : "New game on this day…"}</option>}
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
          <div className="flex justify-end gap-2 border-t border-slate-100 px-4 sm:px-6 py-4">
            <button type="button" onClick={() => setOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={(!!game && !allowed.some((p) => p.id === pos)) || pending}
              data-pending={pending}
              className="btn-primary"
            >
              {!game ? "Next" : pending ? "Adding…" : "Add Shift"}
            </button>
          </div>
        </Modal>
      )}
      {open === "game" && (
        <Modal title={clockIn ? "New Office Hours - CLOCK IN" : trainingOnly ? "New Training" : "New Game"} close={() => setOpen(false)} wide>
          <NewGameForm
            day={pickedDay}
            showTypes={showTypes}
            allPositions={positions}
            initialShowTypeId={
              showTypes.some((t) => t.id === showTypeId)
                ? showTypeId
                : usedBy.length === 1
                  ? usedBy[0].id
                  : trainingOnly
                    ? showTypes.find((t) => (clockIn ? isClockInType(t) : !isClockInType(t)))?.id
                    : undefined
            }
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
          late={picker.late}
          onShow={picker.onShow}
          leftOut={picker.leftOut}
          assignedIds={picker.assignedIds}
          seen={picker.seen}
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
export function Modal({ title, close, wide, children }: { title: string; close: () => void; wide?: boolean; children: React.ReactNode }) {
  // A native modal dialog (as in the crew picker): Tab stays inside it, Escape closes it, and the rest of the page is
  // hidden from screen readers. Focus moves to the first field when it opens and goes back where it was when it closes.
  const box = useRef<HTMLDialogElement>(null);
  const closer = useRef(close);
  useEffect(() => {
    closer.current = close;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const d = box.current;
    if (d && !d.open) d.showModal();
    d?.querySelector<HTMLElement>(
      "input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea, button:not([aria-label='Close']):not([disabled]), a[href]",
    )?.focus();
    return () => {
      if (d?.open) d.close();
      before?.focus();
    };
  }, []);
  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog
    <dialog
      ref={box}
      aria-label={title}
      // Escape: let the parent close it (and take it off the page) rather than the browser hiding it.
      onCancel={(e) => {
        e.preventDefault();
        closer.current();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      className={`m-auto max-h-[92vh] rounded-xl bg-white p-0 shadow-xl backdrop:bg-black/50 ${wide ? "w-[min(48rem,calc(100vw-1.5rem))]" : "w-[min(26rem,calc(100vw-1.5rem))]"}`}
    >
      <div className="flex max-h-[92vh] flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 sm:px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={close} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label="Close">
            <XIcon />
          </button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </dialog>
  );
}
