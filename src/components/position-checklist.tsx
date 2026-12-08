"use client";

import { useRef, useState, useTransition } from "react";
import { saveChecklistNote, tickChecklistItem } from "@/app/actions/checklists";
import { XIcon } from "@/components/ui";
import { itemKey, noteKey } from "@/lib/checklist-types";
import type { ShiftChecklist } from "@/lib/checklists";

/**
 * The Checklist button on a shift (Jake, 2026-12-08): the checklist for the position, with items to tick off as you go.
 * Ticks save as they're made and belong to this person and this shift, so the next game starts clean.
 */
export function PositionChecklist({ shiftId, data, label, token }: { shiftId: number; data: ShiftChecklist; label: string; token?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState(() => new Set(data.checked));
  const [notes, setNotes] = useState(data.notes);
  const [problem, setProblem] = useState("");
  const [, start] = useTransition();
  const keys = data.sections.flatMap((s) => s.items.filter((i) => i.check).map((i) => itemKey(s.heading, i.text)));
  const total = keys.length;
  const done = keys.filter((k) => checked.has(k)).length;

  const tick = (key: string, on: boolean) => {
    setProblem("");
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
    start(async () => {
      const r = await tickChecklistItem(shiftId, key, on, token).catch(() => ({
        ok: false as const,
        error: "Couldn't save. Check your connection.",
      }));
      if (!r.ok) {
        // Put it back so the screen never claims something that wasn't saved.
        setChecked((prev) => {
          const next = new Set(prev);
          if (on) next.delete(key);
          else next.add(key);
          return next;
        });
        setProblem(`Not saved: ${r.error}`);
      }
    });
  };
  const saveNote = (key: string, text: string) => {
    if ((data.notes[key] ?? "") === text) return;
    start(async () => {
      const r = await saveChecklistNote(shiftId, key, text, token).catch(() => ({
        ok: false as const,
        error: "Couldn't save. Check your connection.",
      }));
      if (!r.ok) setProblem(`Not saved: ${r.error}`);
      else data.notes[key] = text;
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
      >
        Checklist
        {total > 0 && (
          <span className="ml-1.5 text-slate-500">
            {done}/{total}
          </span>
        )}
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- clicking the backdrop is a mouse shortcut; Escape closes the dialog */}
      <dialog
        ref={dialog}
        aria-label={`Checklist: ${data.title}`}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(34rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="p-5 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{data.title}</h2>
              <p className="text-slate-500">{label}</p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className="min-h-11 min-w-11 rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <XIcon />
            </button>
          </div>
          <p className="mt-3 font-medium" role="status" aria-live="polite">
            {done} of {total} done{total > 0 && done === total ? ". All finished!" : ""}
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className="h-full bg-brand transition-all" style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
          </div>
          {problem && (
            <p className="mt-3 rounded-md bg-red-50 px-3 py-2 text-red-800" role="alert">
              {problem}
            </p>
          )}
          <div className="mt-4 space-y-5">
            {data.sections.map((s, n) => (
              <section key={n} aria-label={s.heading || undefined}>
                {s.heading && <h3 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">{s.heading}</h3>}
                <ul className="space-y-0.5">
                  {s.items.map((i, k) => {
                    const key = itemKey(s.heading, i.text);
                    const pad = { paddingLeft: `${i.level * 1.5}rem` };
                    if (!i.check)
                      return (
                        <li key={k} style={pad} className="px-1 py-1 text-slate-600">
                          {i.text}
                        </li>
                      );
                    return (
                      <li key={k} style={pad}>
                        <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-1 py-2 hover:bg-slate-50">
                          <input
                            type="checkbox"
                            className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]"
                            checked={checked.has(key)}
                            onChange={(e) => tick(key, e.target.checked)}
                          />
                          <span className={checked.has(key) ? "text-slate-500 line-through" : ""}>
                            {i.text}
                            {i.hint && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 no-underline">{i.hint}</span>}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
                {s.notes && (
                  <label className="mt-1 block">
                    <span className="label">{s.heading || "Notes"} (only you see these)</span>
                    <textarea
                      className="input"
                      rows={3}
                      maxLength={2000}
                      value={notes[noteKey(s.heading)] ?? ""}
                      onChange={(e) => setNotes((m) => ({ ...m, [noteKey(s.heading)]: e.target.value }))}
                      onBlur={(e) => saveNote(noteKey(s.heading), e.target.value)}
                    />
                  </label>
                )}
              </section>
            ))}
          </div>
          <p className="mt-5 text-xs text-slate-500">Your ticks are only for you and this shift. The next game starts with a clean checklist.</p>
        </div>
      </dialog>
    </>
  );
}
