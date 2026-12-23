"use client";

import { rules } from "@/lib/rules";
import { celebrate } from "./celebrate";
import { toast } from "@/components/toaster";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { deletePositionShifts, saveCrew } from "@/app/actions";
import type { Eligible, LateEligible, LeftOut, OnShowEligible } from "@/lib/data";
import { formatHours, formatTime } from "@/lib/time";
import { Avatar, SeenEye } from "./ui";
import { ShiftMenu } from "./shift-history";

const MAX_OPEN = 100;

export type CrewHours = Record<number, { week: number; limit: number | null }>;

const hrs = (h: number) => `${formatHours(h)}h`;

/**
 * The pop-up a scheduler opens on a position, laid out like Humanity's: Who is
 * working (remove with the red button) and Available (add with the green one),
 * each with their scheduled hours that week. Only people qualified for the
 * position at this show level and free at that time are available.
 * Update saves who's on it; Publish saves and notifies them; Go back closes;
 * Delete shift takes the position off the game.
 */
export function CrewPicker({
  eventId,
  positionId,
  positionName,
  needed,
  eligible,
  late = [],
  onShow = [],
  leftOut = [],
  assignedIds,
  seen = {},
  openCount = 0,
  hours,
  callTime,
  endTime,
  canPublish,
  gameTitle,
  autoOpen,
  onClose,
}: {
  eventId: number;
  positionId: number;
  positionName: string;
  needed: number;
  eligible: Eligible[];
  /** Free within an hour after call time; added with their own call time when they're free (Jake, 2026-10-14). */
  late?: LateEligible[];
  /** Working another position on this game; adding one moves them here (Jake, 2026-10-14). */
  onShow?: OnShowEligible[];
  /** Qualified people who can't be picked, with a neutral reason ("Unavailable", "Already booked"). */
  leftOut?: LeftOut[];
  assignedIds: number[];
  /** When each person on it opened the app and saw this shift; null or missing = not seen yet (Jake, 2026-11-13). */
  seen?: Record<number, string | null>;
  /** Open shifts posted for crew to pick up themselves. */
  openCount?: number;
  /** Hours each person is scheduled that week, and their weekly limit. */
  hours: CrewHours;
  /** The position's call and end times on this game ("YYYY-MM-DD HH:MM:SS"); they can be changed here (Jake, 2026-10-13). */
  callTime: string;
  endTime: string;
  /** Only administrators publish; schedulers get Update only. */
  canPublish: boolean;
  /** The game's name, shown under the position when opened from the schedule. */
  gameTitle?: string;
  /** Opened straight from a shift block on the schedule: no Select crew button, open at once. */
  autoOpen?: boolean;
  onClose?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [state, action, pending] = useActionState(saveCrew, null);
  const [deleting, startDelete] = useTransition();
  const deleteShift = () => {
    const spots = needed + openCount;
    const message = `Delete ${positionName} from this game? ${spots === 1 ? "Its spot is" : `All ${spots} spots are`} removed${
      assignedIds.length ? `, and the ${assignedIds.length === 1 ? "person" : `${assignedIds.length} people`} on it come off the schedule` : ""
    }.`;
    if (!confirm(message)) return;
    startDelete(async () => {
      await deletePositionShifts(eventId, positionId);
      dialog.current?.close();
    });
  };
  const [picked, setPicked] = useState<number[]>(assignedIds);
  const [query, setQuery] = useState("");
  const [openShifts, setOpenShifts] = useState(String(openCount));
  const callHm = callTime.slice(11, 16);
  const endHm = endTime.slice(11, 16);
  const [call, setCall] = useState(callHm);
  const [end, setEnd] = useState(endHm);
  // Length of the shift, to flag people it would put over their weekly limit; an end at or before the call is after midnight.
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const shiftHours = call && end ? ((minutes(end) - minutes(call) + 1440) % 1440 || 1440) / 60 : 0;
  const [round, setRound] = useState(0);
  // Publish without telling anyone (Dec 7 list, Jake).
  const [quiet, setQuiet] = useState(false);
  // The message from Update or Publish shows until the picker is closed and opened again.
  const [sentRound, setSentRound] = useState(-1);
  // Update and Publish close the picker once they save (Jake, 2026-10-13).
  const publishing = useRef(false);
  useEffect(() => {
    if (state?.ok) {
      toast(state.ok);
      dialog.current?.close();
      // The save answered before the schedule was drawn again, so draw it now (Dec 1 list, Jake).
      router.refresh();
    }
    if (state?.ok && publishing.current) celebrate("onair");
    // Only a new answer counts; the router doesn't change what happened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  const openNumber = Math.min(MAX_OPEN, Math.max(0, Math.floor(Number(openShifts) || 0)));
  const match = (p: Eligible) => p.name.toLowerCase().includes(query.toLowerCase());
  const everyone: Eligible[] = [...eligible, ...late, ...onShow];
  const working = picked.map((id) => everyone.find((p) => p.id === id)).filter((p): p is Eligible => !!p);
  const available = eligible.filter((p) => !picked.includes(p.id) && match(p));
  const lateList = late.filter((p) => !picked.includes(p.id) && match(p));
  const onShowList = onShow.filter((p) => !picked.includes(p.id) && match(p));
  // What to say under a name: when someone coming late is free, or the position someone would move from.
  const note = (id: number) => {
    const l = late.find((p) => p.id === id);
    if (l) return `Free at ${formatTime(l.freeAt)}, called in then`;
    const o = onShow.find((p) => p.id === id);
    if (o) return `On ${o.onPosition}, moves here`;
    return null;
  };
  const changed =
    picked.length !== assignedIds.length ||
    picked.some((id) => !assignedIds.includes(id)) ||
    openNumber !== openCount ||
    call !== callHm ||
    end !== endHm;

  const open = () => {
    setPicked(assignedIds);
    setQuery("");
    setOpenShifts(String(openCount));
    setCall(callHm);
    setEnd(endHm);
    setRound((r) => r + 1);
    dialog.current?.showModal();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void (autoOpen && open()), []);
  const add = (id: number) => setPicked((p) => [...p, id]);
  // Suggested crew for the spots still empty: qualified and free (everyone listed is), not pushed over their
  // weekly limit by this shift, fewest hours scheduled that week first. They're only checked here; Update saves.
  const emptySpots = Math.max(0, needed - picked.length);
  const suggestions = eligible
    .filter((p) => !picked.includes(p.id))
    .map((p) => ({ p, h: hours[p.id] ?? { week: 0, limit: null } }))
    .filter(({ h }) => h.limit == null || h.week + shiftHours <= h.limit + 1e-9)
    .sort((a, b) => a.h.week - b.h.week || a.p.lastName.localeCompare(b.p.lastName) || a.p.firstName.localeCompare(b.p.firstName))
    .slice(0, emptySpots)
    .map(({ p }) => p.id);
  const suggest = () => setPicked((p) => [...p, ...suggestions]);
  const remove = (id: number) => setPicked((p) => p.filter((x) => x !== id));

  const row = (p: Eligible, on: boolean) => {
    const h = hours[p.id] ?? { week: 0, limit: null };
    // People already on it count this shift in their week; for others, it would be added.
    const after = h.week + (assignedIds.includes(p.id) ? 0 : shiftHours);
    const over = h.limit != null && after > h.limit + 1e-9;
    // Within 3 hours of their weekly limit already (Jake, 2026-10-15): the row turns yellow.
    const nearLimit = rules().nearLimit;
    const near = nearLimit > 0 && h.limit != null && h.limit - h.week <= nearLimit + 1e-9;
    // Hour limits are enforced (Nov 30 list, Jake): this shift can't go to someone it would put over.
    const blocked = over && !assignedIds.includes(p.id);
    return (
      <li key={p.id} className={`flex items-center gap-3 px-4 py-2 ${near ? "bg-yellow-100" : ""}`}>
        <Avatar person={p} size={32} />
        {/* Clicking a name adds or takes off the person, like the + and − beside it (Nov 30 list, Jake). Someone a shift
            would put over their weekly limit can't be added. */}
        <span className="min-w-0 flex-1 text-sm">
          <button
            type="button"
            onClick={() => (on ? remove(p.id) : blocked ? undefined : add(p.id))}
            aria-disabled={!on && blocked}
            className={`rounded text-left font-medium ${!on && blocked ? "cursor-not-allowed text-slate-500" : "hover:underline"}`}
          >
            {p.lastName}, {p.firstName}
          </button>
          {on && assignedIds.includes(p.id) && <SeenEye seenAt={seen[p.id] ?? null} className="ml-1.5 text-slate-500" />}
          <span className="mx-1.5 text-slate-300" aria-hidden>
            |
          </span>
          <span className={`time ${over ? "font-medium text-amber-700" : "text-slate-500"}`} title="Hours scheduled this week">
            {h.limit != null ? (
              <>
                {formatHours(h.week)} of {h.limit} hrs this week
              </>
            ) : (
              <>{hrs(h.week)} this week</>
            )}
          </span>
          {!assignedIds.includes(p.id) && note(p.id) && <span className="block text-xs text-sky-700">{note(p.id)}</span>}
          {over ? (
            <span className="block text-xs text-amber-700">
              {blocked ? "Can't be added: this shift would put them over their weekly limit" : "This shift puts them over their weekly limit"}
            </span>
          ) : (
            near && (
              <span className="block text-xs text-yellow-800">
                Within {nearLimit} {nearLimit === 1 ? "hour" : "hours"} of their weekly limit
              </span>
            )
          )}
        </span>
        {on ? (
          <button
            type="button"
            onClick={() => remove(p.id)}
            className="rounded-full text-red-500 hover:bg-red-50"
            aria-label={`Take ${p.name} off ${positionName}`}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M9 9l6 6M15 9l-6 6" strokeLinecap="round" />
            </svg>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => add(p.id)}
            disabled={blocked}
            className="rounded-full text-emerald-600 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
            aria-label={blocked ? `${p.name} can't be added: over their weekly hour limit` : `Add ${p.name}`}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v8M8 12h8" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </li>
    );
  };

  const section = (title: string, list: Eligible[], on: boolean, empty: string) => (
    <details open className="group border-b border-slate-100">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-semibold text-slate-600">
        {title} ({list.length})
        <svg
          viewBox="0 0 20 20"
          className="h-4 w-4 rotate-180 text-slate-500 transition-transform group-open:rotate-0"
          fill="currentColor"
          aria-hidden
        >
          <path d="M5 12l5-5 5 5z" />
        </svg>
      </summary>
      {list.length ? <ul className="pb-2">{list.map((p) => row(p, on))}</ul> : <p className="px-4 pb-3 text-sm text-slate-500">{empty}</p>}
    </details>
  );

  return (
    <>
      {!autoOpen && (
        <button type="button" onClick={open} className="btn-secondary">
          Select Crew
        </button>
      )}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        onClose={onClose}
        aria-label={`Select ${positionName}`}
        className="m-auto w-[min(32rem,calc(100vw-1.5rem))] rounded-xl p-0 shadow-xl backdrop:bg-black/50"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <form key={round} action={action} onSubmit={() => setSentRound(round)} className="flex max-h-[85vh] flex-col">
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="positionId" value={positionId} />
          {picked.map((id) => (
            <input key={id} type="hidden" name="personIds" value={id} />
          ))}
          <input type="hidden" name="openShifts" value={openNumber} />

          <div className="border-b border-slate-100 p-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-semibold">{positionName}</h2>
              <ShiftMenu
                eventId={eventId}
                positionId={positionId}
                label={gameTitle ? `${positionName} · ${gameTitle}` : positionName}
                onDelete={deleting || pending ? undefined : deleteShift}
              />
            </div>
            {gameTitle && <p className="text-sm font-medium text-slate-700">{gameTitle}</p>}
            <p className="text-sm text-slate-500">
              {picked.length} working · {needed} needed
              {picked.length > needed && <span className="text-sky-700"> · extra spots will be added</span>}
            </p>
            {suggestions.length > 0 && (
              <button
                type="button"
                onClick={suggest}
                className="mt-2 text-sm font-medium text-brand hover:underline"
                title="Fills the empty spots with the people who have the fewest hours this week and room under their limit"
              >
                Suggest {suggestions.length === 1 ? "someone" : `${suggestions.length} people`} (fewest hours this week)
              </button>
            )}
            {everyone.length > 8 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search available"
                className="input mt-3"
                aria-label="Search people"
              />
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {section("Who Is Working", working, true, "No one yet. Add people from Available.")}
            {section(
              "Available",
              available,
              false,
              eligible.length === picked.length
                ? `No one else is qualified for ${positionName} on this show type and free at this time.`
                : "No one matches that search.",
            )}
            {section(
              "Available an Hour After Call",
              lateList,
              false,
              late.length ? "No one matches that search." : "No one else qualified is free within an hour after call time.",
            )}
            {section(
              "Already Working on Show",
              onShowList,
              false,
              onShow.length ? "No one matches that search." : `No one on another position on this game is qualified for ${positionName}.`,
            )}
            {leftOut.length > 0 && (
              <details className="group border-b border-slate-100">
                <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-semibold text-slate-600">
                  Not Available ({leftOut.length})
                  <svg
                    viewBox="0 0 20 20"
                    className="h-4 w-4 rotate-180 text-slate-500 transition-transform group-open:rotate-0"
                    fill="currentColor"
                    aria-hidden
                  >
                    <path d="M5 12l5-5 5 5z" />
                  </svg>
                </summary>
                <ul className="pb-2">
                  {leftOut.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-1.5 text-sm text-slate-600">
                      <span>
                        {p.lastName}, {p.firstName}
                      </span>
                      <span className="text-slate-500">{p.reason}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <div className="flex items-end gap-3 border-t border-slate-100 px-4 py-3">
            <label className="flex-1 text-sm">
              <span className="block font-medium">Call time</span>
              <input type="time" name="callAt" required value={call} onChange={(e) => setCall(e.target.value)} className="input mt-1" />
            </label>
            <label className="flex-1 text-sm">
              <span className="block font-medium">End</span>
              <input type="time" name="endAt" required value={end} onChange={(e) => setEnd(e.target.value)} className="input mt-1" />
            </label>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor={`open-${positionId}`} className="text-sm">
                <span className="block font-medium">Open shifts</span>
                <span className="block text-xs text-slate-500">Spots crew can pick up themselves. Up to {MAX_OPEN}.</span>
              </label>
              <span className="flex shrink-0 items-center">
                <button
                  type="button"
                  onClick={() => setOpenShifts(String(Math.max(0, openNumber - 1)))}
                  className="h-9 w-9 rounded-l-lg border border-slate-300 text-lg leading-none hover:bg-slate-50"
                  aria-label="One fewer open shift"
                >
                  −
                </button>
                <input
                  id={`open-${positionId}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_OPEN}
                  value={openShifts}
                  onChange={(e) => setOpenShifts(e.target.value)}
                  onBlur={() => setOpenShifts(String(openNumber))}
                  className="h-9 w-16 border-y border-slate-300 text-center text-sm time [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => setOpenShifts(String(Math.min(MAX_OPEN, openNumber + 1)))}
                  className="h-9 w-9 rounded-r-lg border border-slate-300 text-lg leading-none hover:bg-slate-50"
                  aria-label="One more open shift"
                >
                  +
                </button>
              </span>
            </div>
            {Number(openShifts) > MAX_OPEN && <p className="mt-1 text-xs text-amber-700">The most is {MAX_OPEN} open shifts per position.</p>}
          </div>

          <div className="border-t border-slate-100 p-4">
            {changed ? (
              <p className="mb-2 text-xs text-amber-700">Unsaved changes</p>
            ) : sentRound !== round ? null : state?.error ? (
              <p className="mb-2 text-xs text-red-700" role="alert">
                {state.error}
              </p>
            ) : state?.ok ? (
              <p className="mb-2 text-xs text-emerald-700" role="status">
                {state.ok}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary mr-auto">
                ‹ Go back
              </button>
              <button name="intent" value="update" className="btn-secondary" disabled={pending} onClick={() => (publishing.current = false)}>
                {pending ? "Saving…" : "Update"}
              </button>
              {canPublish && (
                <button name="intent" value="publish" className="btn-primary" disabled={pending} onClick={() => (publishing.current = true)}>
                  Publish
                </button>
              )}
            </div>
            {canPublish && (
              <div className="mt-2 space-y-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900" role="note">
                <p>
                  <strong>
                    {quiet
                      ? "No one will be notified."
                      : `This will notify ${picked.length} ${picked.length === 1 ? "person" : "people"}${openNumber ? `, plus qualified people about ${openNumber} open ${openNumber === 1 ? "shift" : "shifts"}` : ""}.`}
                  </strong>{" "}
                  {quiet
                    ? "Publish shows the shifts on My Schedule without an email or push."
                    : "Publish sends them an email and push. Update saves quietly."}
                </p>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="notify" value="off" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />
                  Don&rsquo;t Notify When Publishing
                </label>
              </div>
            )}
            <p className="mt-2 text-xs text-slate-500">
              {deleting
                ? "Deleting…"
                : canPublish
                  ? "Update adds them to the shift. Publish also sends them a notification. Delete Shift is under ⋯ at the top."
                  : "Update adds them to the shift. An administrator publishes the schedule and notifies them. Delete Shift is under ⋯ at the top."}
            </p>
          </div>
        </form>
      </dialog>
    </>
  );
}
