"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { formatFilter, parseFilter, type ScheduleFilter } from "@/lib/schedule-filter";
import { showColor } from "@/lib/show-colors";

type ShowTypeOption = { id: number; name: string; color: string; positions: { positionId: number; positionName: string }[] };

/** Every show type and position as picked ids: type id -> set of position ids. */
type Picked = Map<number, Set<number>>;

function toPicked(types: ShowTypeOption[], filter: ScheduleFilter | null): Picked {
  const picked: Picked = new Map();
  for (const t of types) {
    const f = filter ? filter.get(t.id) : "all";
    if (!f) continue;
    picked.set(t.id, new Set(f === "all" ? t.positions.map((p) => p.positionId) : f));
  }
  return picked;
}

/** Back to the URL form; null when everything is picked. */
function toFilter(types: ShowTypeOption[], picked: Picked): ScheduleFilter | null {
  const filter: ScheduleFilter = new Map();
  let everything = true;
  for (const t of types) {
    const set = picked.get(t.id);
    if (!set) {
      everything = false;
      continue;
    }
    const all = t.positions.every((p) => set.has(p.positionId));
    if (!all) everything = false;
    filter.set(t.id, all ? "all" : t.positions.map((p) => p.positionId).filter((id) => set.has(id)));
  }
  return everything ? null : filter;
}

/**
 * A checklist of show types, each opening to its positions, that filters the
 * schedule. Changes apply when the scheduler taps Apply.
 */
export function ShowFilter({ types }: { types: ShowTypeOption[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const current = parseFilter(params.get("f") ?? undefined);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Picked>(() => toPicked(types, current));
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const box = useRef<HTMLDivElement>(null);

  // Start from what the URL says each time the panel opens.
  const raw = params.get("f");
  useEffect(() => {
    if (open) setPicked(toPicked(types, parseFilter(raw ?? undefined)));
  }, [open, raw, types]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const apply = (next: Picked) => {
    const filter = toFilter(types, next);
    const url = new URLSearchParams(params.toString());
    if (filter) url.set("f", formatFilter(filter));
    else url.delete("f");
    setOpen(false);
    router.push(`/schedule?${url}`);
  };

  const setType = (t: ShowTypeOption, on: boolean) => {
    const next = new Map(picked);
    if (on) next.set(t.id, new Set(t.positions.map((p) => p.positionId)));
    else next.delete(t.id);
    setPicked(next);
  };
  const setPosition = (t: ShowTypeOption, positionId: number, on: boolean) => {
    const next = new Map(picked);
    const set = new Set(next.get(t.id) ?? []);
    if (on) set.add(positionId);
    else set.delete(positionId);
    if (set.size) next.set(t.id, set);
    else next.delete(t.id);
    setPicked(next);
  };

  const summary = !current
    ? "All shows & positions"
    : (() => {
        const names = types.filter((t) => current.has(t.id));
        const partial = names.some((t) => current.get(t.id) !== "all");
        const label = names.length === 1 ? names[0].name : `${names.length} show types`;
        return names.length === 0 ? "No shows picked" : partial ? `${label} · some positions` : label;
      })();

  return (
    <div ref={box} className="relative">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ring-1 ring-inset ${
            current ? "bg-brand text-white ring-brand" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"
          }`}
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden>
            <path d="M3 4h14l-5.5 6.5V16l-3 1.5v-7L3 4z" />
          </svg>
          {summary}
          <span aria-hidden>▾</span>
        </button>
        {current && (
          <button type="button" onClick={() => apply(toPicked(types, null))} className="text-sm font-medium text-brand hover:underline">
            Show Everything
          </button>
        )}
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Filter by show type and position"
          className="absolute z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-slate-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-sm">
            <span className="font-semibold">Show Types &amp; Positions</span>
            <span className="flex gap-3">
              <button type="button" className="text-brand hover:underline" onClick={() => setPicked(toPicked(types, null))}>
                All
              </button>
              <button type="button" className="text-brand hover:underline" onClick={() => setPicked(new Map())}>
                None
              </button>
            </span>
          </div>
          <ul className="max-h-[60vh] overflow-y-auto py-1">
            {types.map((t) => {
              const set = picked.get(t.id);
              const all = !!set && t.positions.every((p) => set.has(p.positionId));
              const isOpen = expanded.has(t.id);
              return (
                <li key={t.id}>
                  <div className="flex items-center gap-2 px-4 py-1.5">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand"
                      checked={!!set}
                      ref={(el) => {
                        if (el) el.indeterminate = !!set && !all;
                      }}
                      onChange={(e) => setType(t, e.target.checked)}
                      aria-label={t.name}
                    />
                    <span className={`h-2 w-2 shrink-0 rounded-full ${showColor(t.color).dot}`} />
                    <button
                      type="button"
                      className="flex flex-1 items-center justify-between text-left text-sm font-medium"
                      onClick={() => {
                        const next = new Set(expanded);
                        if (isOpen) next.delete(t.id);
                        else next.add(t.id);
                        setExpanded(next);
                      }}
                      aria-expanded={isOpen}
                    >
                      {t.name}
                      <span className="text-xs text-slate-500">
                        {set ? `${set.size}/${t.positions.length}` : ""} <span aria-hidden="true">{isOpen ? "▴" : "▾"}</span>
                      </span>
                      {/* After the visible words, so the button's name still begins with what's on it (WCAG 2.5.3, walkthrough Dec 14). */}
                      <span className="sr-only"> positions</span>
                    </button>
                  </div>
                  {isOpen && (
                    <ul className="pb-1 pl-11">
                      {t.positions.length === 0 && <li className="py-1 text-xs text-slate-500">No positions set up for this show type.</li>}
                      {t.positions.map((p) => (
                        <li key={p.positionId}>
                          <label className="flex items-center gap-2 py-1 text-sm text-slate-700">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-brand"
                              checked={!!set?.has(p.positionId)}
                              onChange={(e) => setPosition(t, p.positionId, e.target.checked)}
                            />
                            {p.positionName}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex justify-end gap-2 border-t border-slate-100 px-4 py-2">
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={() => apply(picked)} disabled={picked.size === 0}>
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
