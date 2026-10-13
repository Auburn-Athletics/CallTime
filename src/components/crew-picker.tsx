"use client";

import { useRef, useState } from "react";
import { setPositionCrew } from "@/app/actions";
import type { Eligible } from "@/lib/data";
import { PERSON_TYPE_LABEL } from "@/lib/people";
import { Avatar } from "./ui";

/**
 * The pop-up a scheduler opens on a position: everyone qualified, approved
 * for the show type, and free at that time. Tap as many as needed, then Done.
 */
export function CrewPicker({
  eventId,
  positionId,
  positionName,
  needed,
  eligible,
  assignedIds,
}: {
  eventId: number;
  positionId: number;
  positionName: string;
  needed: number;
  eligible: Eligible[];
  assignedIds: number[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<number[]>(assignedIds);
  const [query, setQuery] = useState("");
  const shown = eligible.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));

  const open = () => {
    setPicked(assignedIds);
    setQuery("");
    dialog.current?.showModal();
  };
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <>
      <button type="button" onClick={open} className="btn-secondary">
        Select crew
      </button>
      <dialog
        ref={dialog}
        aria-label={`Select ${positionName}`}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-xl backdrop:bg-slate-900/40"
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      >
        <form
          action={async (form) => {
            await setPositionCrew(form);
            dialog.current?.close();
          }}
          className="flex max-h-[80vh] flex-col"
        >
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="positionId" value={positionId} />
          {picked.map((id) => (
            <input key={id} type="hidden" name="personIds" value={id} />
          ))}

          <div className="border-b border-slate-100 p-4">
            <h2 className="text-lg font-semibold">{positionName}</h2>
            <p className="text-sm text-slate-500">
              {picked.length} selected · {needed} needed
              {picked.length > needed && <span className="text-sky-700"> · extra spots will be added</span>}
            </p>
            {eligible.length > 8 && (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search"
                className="input mt-3"
                aria-label="Search people"
              />
            )}
          </div>

          <ul className="flex-1 overflow-y-auto p-2">
            {shown.map((p) => {
              const on = picked.includes(p.id);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => toggle(p.id)}
                    aria-pressed={on}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${on ? "bg-brand-light" : "hover:bg-slate-50"}`}
                  >
                    <Avatar person={p} size={36} />
                    <span className="flex-1">
                      <span className="block text-sm font-medium">{p.name}</span>
                      <span className="block text-xs text-slate-500">{PERSON_TYPE_LABEL[p.type]}</span>
                    </span>
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-full border text-sm ${
                        on ? "border-brand bg-brand text-white" : "border-slate-300"
                      }`}
                      aria-hidden
                    >
                      {on && "✓"}
                    </span>
                  </button>
                </li>
              );
            })}
            {eligible.length === 0 && (
              <li className="p-4 text-sm text-slate-500">
                No one is qualified for {positionName}, approved for this show type, and free at this time.
              </li>
            )}
          </ul>

          <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
            <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary">
              Cancel
            </button>
            <button className="btn-primary min-w-24">Done</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
