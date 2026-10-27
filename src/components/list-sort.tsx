"use client";

import { useState } from "react";

type Key = { id: string; label: string; attr: string; numeric?: boolean; desc?: boolean };

/**
 * Sort buttons for the report lists that aren't tables (Released Shifts, Late
 * Clock-Ins, Late Availability; Jake 2026-10-19): reorders the list `target`'s
 * items by one of their data-sort-* attributes. Clicking the same button again flips it.
 */
export function ListSort({ target, keys }: { target: string; keys: Key[] }) {
  const [on, setOn] = useState<{ id: string; flip: boolean } | null>(null);
  const sort = (k: Key) => {
    const flip = on?.id === k.id ? !on.flip : false;
    setOn({ id: k.id, flip });
    const list = document.getElementById(target);
    if (!list) return;
    const dir = (k.desc ? -1 : 1) * (flip ? -1 : 1);
    const items = [...list.children] as HTMLElement[];
    items
      .map((el, i) => ({ el, i, v: el.dataset[k.attr] ?? "" }))
      .sort((a, b) => dir * (k.numeric ? Number(a.v) - Number(b.v) : a.v.localeCompare(b.v)) || a.i - b.i)
      .forEach(({ el }) => list.appendChild(el));
  };
  return (
    <div className="flex items-center gap-1 text-sm" role="group" aria-label="Sort the list">
      <span className="text-slate-500">Sort:</span>
      {keys.map((k) => (
        <button
          key={k.id}
          type="button"
          onClick={() => sort(k)}
          aria-pressed={on?.id === k.id}
          className={`rounded-md px-2 py-0.5 font-medium ${on?.id === k.id ? "bg-brand text-white" : "text-brand hover:bg-brand-light"}`}
        >
          {k.label}
          {on?.id === k.id && <span aria-hidden>{(k.desc ? !on.flip : on.flip) ? " ▼" : " ▲"}</span>}
        </button>
      ))}
    </div>
  );
}
