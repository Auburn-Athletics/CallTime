"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "@/components/toaster";
import {
  applySuggestedCrew,
  deleteSavedCrew,
  saveCrewAs,
  savedCrewList,
  shiftWholeGame,
  suggestCrew,
  applySavedCrew,
  type SavedCrewRow,
  type Suggestion,
} from "@/app/actions";

/**
 * Suggested Crew (Dec 21 list, Jake): for each empty spot, the best free, qualified person (most times in that position on
 * this kind of show, then the fewest hours that week). The scheduler unticks anyone they don't want; nothing is published.
 */
export function SuggestCrew({ eventId, label }: { eventId: number; label?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const router = useRouter();
  const open = () => {
    setList(null);
    setError(undefined);
    setOff(new Set());
    dialog.current?.showModal();
    start(async () => {
      const r = await suggestCrew(eventId);
      if (r.error) setError(r.error);
      setList(r.suggestions ?? []);
      setSkipped(r.unfilled ?? []);
    });
  };
  const add = () =>
    start(async () => {
      const picks = (list ?? []).filter((s) => !off.has(s.shiftId)).map((s) => ({ shiftId: s.shiftId, personId: s.personId }));
      const r = await applySuggestedCrew(eventId, picks);
      dialog.current?.close();
      router.refresh();
      toast(r.error ?? r.ok ?? "Done", r.error ? "error" : "ok");
    });
  const chosen = (list ?? []).filter((s) => !off.has(s.shiftId)).length;
  return (
    <>
      <button type="button" className="btn-secondary" onClick={open}>
        Suggest Crew{label ? ` (${label})` : ""}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`suggest-${eventId}`}
        className="w-[min(36rem,calc(100vw-2rem))] m-auto rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6">
          <h2 id={`suggest-${eventId}`} className="text-lg font-semibold">
            Suggested Crew
          </h2>
          <p className="mt-1 text-sm text-slate-600">One person for each empty spot. Untick anyone you don&apos;t want. Nothing is published.</p>
          {pending && !list ? (
            <p className="py-4 text-sm text-slate-500">Looking…</p>
          ) : (
            <>
              {error && (
                <p className="py-2 text-sm text-red-700" role="alert">
                  {error}
                </p>
              )}
              <ul className="my-3 max-h-80 divide-y divide-slate-100 overflow-y-auto text-sm">
                {(list ?? []).map((s) => (
                  <li key={s.shiftId}>
                    <label className="flex cursor-pointer items-start gap-3 py-2">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4"
                        checked={!off.has(s.shiftId)}
                        onChange={(e) =>
                          setOff((o) => {
                            const n = new Set(o);
                            if (e.target.checked) n.delete(s.shiftId);
                            else n.add(s.shiftId);
                            return n;
                          })
                        }
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">
                          {s.positionName}: {s.name}
                        </span>
                        <span className="block text-xs text-slate-600">{s.reason}</span>
                      </span>
                    </label>
                  </li>
                ))}
                {list && !list.length && <li className="py-3 text-slate-500">No empty spots that you schedule, or nobody is free for them.</li>}
              </ul>
              {skipped.length > 0 && <p className="text-xs text-slate-600">Nobody free and under their hour limit for: {skipped.join(", ")}.</p>}
            </>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled={pending || !chosen} onClick={add}>
              Add {chosen || ""} {chosen === 1 ? "Person" : "People"}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

/** Saved Crews (Dec 21 list, Jake): save the crew on this game by name and use it again on the next game of the same sport. */
export function SavedCrews({ eventId, label }: { eventId: number; label?: string }) {
  const [open, setOpen] = useState(false);
  const [crews, setCrews] = useState<SavedCrewRow[] | null>(null);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const load = () =>
    start(async () => {
      setCrews(await savedCrewList(eventId));
    });
  const say = (r: { error?: string; ok?: string }) => toast(r.error ?? r.ok ?? "Done", r.error ? "error" : "ok");
  return (
    <div className="relative">
      <button
        type="button"
        className="btn-secondary"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          if (!crews) load();
        }}
      >
        Saved Crews{label ? ` (${label})` : ""}
      </button>
      {open && (
        <div className="card absolute right-0 z-20 mt-2 w-80 max-w-[90vw] p-2 text-left text-sm shadow-lg">
          <p className="px-2 py-1 text-xs text-slate-500">Use a saved crew to fill the empty spots:</p>
          {!crews || (pending && !crews.length) ? (
            <p className="px-2 py-2 text-slate-500">Loading…</p>
          ) : crews.length ? (
            <ul>
              {crews.map((c) => (
                <li key={c.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-baseline justify-between gap-3 rounded-md px-2 py-2 text-left hover:bg-slate-50"
                    onClick={() =>
                      start(async () => {
                        const r = await applySavedCrew(eventId, c.id);
                        setOpen(false);
                        router.refresh();
                        say(r);
                      })
                    }
                  >
                    <span className="truncate font-medium">{c.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{c.people} people</span>
                  </button>
                  {c.mine && (
                    <button
                      type="button"
                      className="btn btn-sm text-slate-500 hover:text-red-600"
                      aria-label={`Delete saved crew ${c.name}`}
                      onClick={() =>
                        start(async () => {
                          say(await deleteSavedCrew(c.id));
                          setCrews(await savedCrewList(eventId));
                        })
                      }
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-2 text-slate-500">No saved crews for this sport yet.</p>
          )}
          <form
            className="mt-2 flex gap-2 border-t border-slate-100 p-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await saveCrewAs(eventId, name);
                say(r);
                if (!r.error) {
                  setName("");
                  setCrews(await savedCrewList(eventId));
                }
              });
            }}
          >
            <input
              className="input min-w-0 flex-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name this crew"
              aria-label="Name for the saved crew"
              maxLength={80}
            />
            <button className="btn-primary" disabled={pending || !name.trim()}>
              Save
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/** Change Times for the Whole Game (Dec 21 list, Jake): one new game time moves the game and every shift by the same amount. */
export function ChangeGameTimes({ eventId, startsAt }: { eventId: number; startsAt: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(startsAt);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => dialog.current?.showModal()}>
        Change Game Time
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={`times-${eventId}`}
        className="w-[min(30rem,calc(100vw-2rem))] m-auto rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <form
          className="p-4 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            setError(undefined);
            start(async () => {
              const r = await shiftWholeGame(eventId, value);
              if (r.error) return setError(r.error);
              dialog.current?.close();
              router.refresh();
              toast(r.ok ?? "Done", "ok");
            });
          }}
        >
          <h2 id={`times-${eventId}`} className="text-lg font-semibold">
            Change Game Time
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Pick the new start time. The game, its call time and every shift on all of its crews move by the same amount, so each person keeps the
            same time before the game. Everyone moved needs publishing again.
          </p>
          <label className="mt-3 block text-sm font-medium">
            New game start
            <input type="datetime-local" className="input mt-1 w-full" value={value} onChange={(e) => setValue(e.target.value)} required />
          </label>
          {error && (
            <p className="mt-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button className="btn-primary" disabled={pending}>
              {pending ? "Moving…" : "Move Everything"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
