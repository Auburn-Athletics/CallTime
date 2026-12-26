"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { changeShowType, loadShiftHistory, showTypeChoices, type HistoryEntry, type ShowTypeChoice } from "@/app/schedule/picker-actions";
import { formatShortDay, formatTime } from "@/lib/time";
import { XIcon } from "@/components/ui";

/**
 * The ⋯ menu in the top right of the crew picker, with Shift History (Jake,
 * 2026-10-16): when the shift was created, who was added or taken off, when it
 * was published and seen, released and picked up, oldest first. Also Change
 * Show Type (Jake, 2026-10-19), for a game that moves after it's published.
 */
export function ShiftMenu({
  eventId,
  positionId,
  label,
  onDelete,
}: {
  eventId: number;
  positionId: number;
  label: string;
  /** Delete Shift, kept in this menu so it isn't a thumb's width from Update (walkthrough, 2026-11-13). It asks first. */
  onDelete?: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ error?: string; entries?: HistoryEntry[] } | null>(null);
  const [loading, start] = useTransition();
  const typeDialog = useRef<HTMLDialogElement>(null);
  // The schedule redraws once the Change Show Type box closes, not on Save: redrawing can close the crew picker under it before the "Moved to" message is read.
  const router = useRouter();
  const typeChanged = useRef(false);
  const [types, setTypes] = useState<{ error?: string; current?: number | null; choices?: ShowTypeChoice[] } | null>(null);
  const openTypes = () => {
    setMenu(false);
    setTypes(null);
    typeDialog.current?.showModal();
    start(async () => setTypes(await showTypeChoices(eventId)));
  };
  useEffect(() => {
    if (!menu) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [menu]);
  const openHistory = () => {
    setMenu(false);
    setResult(null);
    dialog.current?.showModal();
    start(async () => setResult(await loadShiftHistory(eventId, positionId)));
  };

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setMenu(!menu)}
        aria-label="More shift options"
        aria-haspopup="menu"
        aria-expanded={menu}
        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      >
        <svg viewBox="0 0 20 20" className="h-5 w-5" fill="currentColor" aria-hidden>
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>
      {menu && (
        <div role="menu" className="absolute top-full right-0 z-10 mt-1 w-44 rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg">
          <button type="button" role="menuitem" onClick={openHistory} className="block w-full px-4 py-2 text-left hover:bg-slate-50">
            Shift History
          </button>
          <button type="button" role="menuitem" onClick={openTypes} className="block w-full px-4 py-2 text-left hover:bg-slate-50">
            Change Show Type
          </button>
          {onDelete && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false);
                onDelete();
              }}
              className="block w-full border-t border-slate-100 px-4 py-2 text-left text-red-700 hover:bg-red-50"
            >
              Delete Shift
            </button>
          )}
        </div>
      )}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={typeDialog}
        aria-label="Change Show Type"
        onClose={() => {
          if (typeChanged.current) router.refresh();
          typeChanged.current = false;
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === typeDialog.current) typeDialog.current?.close();
        }}
        className="m-auto w-[min(28rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        {types?.choices ? (
          <ShowTypeForm
            eventId={eventId}
            label={label}
            current={types.current ?? null}
            choices={types.choices}
            close={() => typeDialog.current?.close()}
            onSaved={() => (typeChanged.current = true)}
          />
        ) : (
          <div className="p-4 sm:p-6 text-sm">
            <h2 className="text-lg font-semibold">Change Show Type</h2>
            <p
              className={`mt-4 rounded-lg px-3 py-3 ${types?.error ? "bg-red-50 text-red-800" : "bg-slate-50 text-slate-500"}`}
              role={types?.error ? "alert" : undefined}
            >
              {types?.error ?? "Loading…"}
            </p>
            <button type="button" onClick={() => typeDialog.current?.close()} className="btn-secondary mt-4">
              Close
            </button>
          </div>
        )}
      </dialog>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label="Shift History"
        onClick={(e) => {
          e.stopPropagation();
          if (e.target === dialog.current) dialog.current?.close();
        }}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">Shift History</h2>
              <p className="text-slate-500">{label}</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <XIcon />
            </button>
          </div>
          {loading || !result ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Loading the history…</p>
          ) : result.error ? (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-red-800" role="alert">
              {result.error}
            </p>
          ) : !result.entries?.length ? (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-3 text-slate-500">Nothing has happened to this shift yet.</p>
          ) : (
            <ol className="mt-4 space-y-3 border-l-2 border-slate-200 pl-4">
              {result.entries.map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute top-1.5 -left-[1.3rem] h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-white" aria-hidden />
                  <p className="text-xs text-slate-500 time">{e.at ? `${formatShortDay(e.at)}, ${formatTime(e.at)}` : "Before history began"}</p>
                  <p className="font-medium">{e.text}</p>
                  {e.note && <p className="text-slate-600">&ldquo;{e.note}&rdquo;</p>}
                  {e.by && <p className="text-xs text-slate-500">by {e.by}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </dialog>
    </div>
  );
}

/** Picks the game's new show type. The crew stays; their pay follows the new show type. */
function ShowTypeForm({
  eventId,
  label,
  current,
  choices,
  close,
  onSaved,
}: {
  eventId: number;
  label: string;
  current: number | null;
  choices: ShowTypeChoice[];
  close: () => void;
  onSaved: () => void;
}) {
  const [picked, setPicked] = useState(current ? String(current) : "");
  const [result, setResult] = useState<{ error?: string; ok?: string } | null>(null);
  const [saving, start] = useTransition();
  const before = choices.find((c) => c.id === current);
  const after = choices.find((c) => String(c.id) === picked);
  return (
    // Not a <form>: this sits inside the crew picker's form, and a nested form's submit would send that one too.
    <div className="p-4 sm:p-6 text-sm">
      <h2 className="text-lg font-semibold">Change Show Type</h2>
      <p className="text-slate-500">{label.split(" · ").slice(1).join(" · ") || label}</p>
      <label className="mt-4 block">
        <span className="label">Show type</span>
        <select className="input" value={picked} onChange={(e) => (setPicked(e.target.value), setResult(null))} required>
          {!current && <option value="">Pick a show type</option>}
          {choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-slate-600">
        The crew and their shifts stay as they are, published or not.
        {after && before && after.pays !== before.pays ? ` Pay changes from ${before.pays} to ${after.pays}.` : ""}
      </p>
      {result && (
        <p
          className={`mt-3 rounded-lg px-3 py-2 ${result.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}
          role={result.error ? "alert" : "status"}
        >
          {result.error ?? result.ok}
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          className="btn-primary"
          disabled={saving || !picked || Number(picked) === current || !!result?.ok}
          onClick={() =>
            start(async () => {
              const r = await changeShowType(eventId, Number(picked));
              setResult(r);
              if (r.ok) onSaved();
            })
          }
        >
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={close} className="btn-secondary">
          {result?.ok ? "Done" : "Cancel"}
        </button>
      </div>
    </div>
  );
}
