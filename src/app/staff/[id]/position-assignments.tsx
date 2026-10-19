"use client";

import { useActionState, useState } from "react";
import { savePositionAssignments } from "@/app/actions";
import { ownRateName, perHour, RATE_FIELD, rateKindLabel, RATE_KINDS, type RateKind, type RateSet } from "@/lib/pay";
import { showColor } from "@/lib/show-colors";

type ShowLevel = {
  id: number;
  name: string;
  color: string;
  /** Which of a position's rates this show type pays (Linear, Football or hourly); the rate box beside it edits that one. */
  basis: RateKind;
};
type PositionRow = {
  id: number;
  name: string;
  /** The position's starting rates. */
  rates: RateSet;
  /** hourlyOnly positions (Office Hours, Training) have one hourly rate, shown beside the position. */
  hourlyOnly?: boolean;
  /** Show types that use this position; checking the position starts with these show levels. */
  usedBy: number[];
};

const dollars = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2));
const levelKey = (positionId: number, showTypeId: number) => `${positionId}:${showTypeId}`;

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
      fill="currentColor"
      aria-hidden
    >
      <path d="M5 8l5 5 5-5z" />
    </svg>
  );
}

function LevelDots({ levels }: { levels: ShowLevel[] }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1">
      {levels.map((t) => (
        <span
          key={t.id}
          className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] ring-1 ring-inset ${showColor(t.color).chip}`}
        >
          {t.name}
        </span>
      ))}
    </span>
  );
}

/**
 * Position assignments: each position as a checkbox, and under a checked
 * position its show levels, the show types they're approved to work in that
 * position (Jake, 2026-10-13). Each show level has the pay rate it uses.
 * Read-only (schedulers, and a person's own profile) lists only what they're set up for.
 */
export function PositionAssignments({
  personId,
  positions,
  showTypes,
  levelKeys,
  rates,
  readOnly = false,
}: {
  personId: number;
  readOnly?: boolean;
  positions: PositionRow[];
  showTypes: ShowLevel[];
  levelKeys: string[];
  rates: { positionId: number; rates: RateSet }[];
}) {
  const [state, action, pending] = useActionState(savePositionAssignments, null);
  const [picked, setPicked] = useState(new Set(rates.map((r) => r.positionId)));
  const [levels, setLevels] = useState(new Set(levelKeys));
  // Rate boxes keyed "<kind>-<position>", e.g. "linear-12".
  const [rateText, setRateText] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const p of positions) for (const k of RATE_KINDS) out[`${k}-${p.id}`] = dollars(p.rates[k]);
    for (const r of rates) for (const k of RATE_KINDS) out[`${k}-${r.positionId}`] = dollars(r.rates[k]);
    return out;
  });
  const [open, setOpen] = useState(new Set<number>());
  const [dirty, setDirty] = useState(false);

  const change = (fn: () => void) => {
    fn();
    setDirty(true);
  };
  const levelsOf = (p: PositionRow) => showTypes.filter((t) => levels.has(levelKey(p.id, t.id)));
  const everything = positions.every((p) => picked.has(p.id) && showTypes.every((t) => levels.has(levelKey(p.id, t.id))));

  const togglePosition = (p: PositionRow) =>
    change(() => {
      const nextPicked = new Set(picked);
      const nextLevels = new Set(levels);
      const nextOpen = new Set(open);
      if (picked.has(p.id)) {
        nextPicked.delete(p.id);
        showTypes.forEach((t) => nextLevels.delete(levelKey(p.id, t.id)));
        nextOpen.delete(p.id);
      } else {
        nextPicked.add(p.id);
        // Start with the show types that use this position (all of them if none does), then open its show levels.
        const start = p.usedBy.length ? p.usedBy : showTypes.map((t) => t.id);
        start.forEach((t) => nextLevels.add(levelKey(p.id, t)));
        nextOpen.add(p.id);
      }
      setPicked(nextPicked);
      setLevels(nextLevels);
      setOpen(nextOpen);
    });
  const toggleLevel = (p: PositionRow, showTypeId: number) =>
    change(() => {
      const next = new Set(levels);
      const key = levelKey(p.id, showTypeId);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      setLevels(next);
    });
  const toggleAllLevels = (p: PositionRow) =>
    change(() => {
      const next = new Set(levels);
      const all = showTypes.every((t) => next.has(levelKey(p.id, t.id)));
      showTypes.forEach((t) => (all ? next.delete(levelKey(p.id, t.id)) : next.add(levelKey(p.id, t.id))));
      setLevels(next);
    });
  const selectAll = () =>
    change(() => {
      if (everything) {
        setPicked(new Set());
        setLevels(new Set());
      } else {
        setPicked(new Set(positions.map((p) => p.id)));
        setLevels(new Set(positions.flatMap((p) => showTypes.map((t) => levelKey(p.id, t.id)))));
      }
    });

  const rateBox = (p: PositionRow, basis: RateKind, label: string) => {
    const flat = !perHour(basis);
    const key = `${basis}-${p.id}`;
    return (
      <span className="relative inline-flex shrink-0 items-center">
        <span className="pointer-events-none absolute left-2.5 text-xs text-slate-500">$</span>
        <input
          inputMode="decimal"
          value={rateText[key] ?? ""}
          onChange={(e) => change(() => setRateText({ ...rateText, [key]: e.target.value }))}
          placeholder="0.00"
          className={`rounded-lg border border-slate-300 py-1 pl-5 text-right text-sm tabular-nums ${flat ? "w-28 pr-12" : "w-24 pr-8"}`}
          aria-label={label}
        />
        <span className="pointer-events-none absolute right-2.5 text-xs text-slate-500">{flat ? "/game" : "/hr"}</span>
      </span>
    );
  };

  if (readOnly) {
    const mine = positions.filter((p) => picked.has(p.id));
    return mine.length ? (
      <ul className="divide-y divide-slate-100">
        {mine.map((p) => {
          const on = levelsOf(p);
          return (
            <li key={p.id} className="px-4 py-2.5 text-sm">
              <p className="font-medium">{p.name}</p>
              {on.length ? <LevelDots levels={on} /> : <p className="text-xs text-amber-700">No show levels yet</p>}
            </li>
          );
        })}
      </ul>
    ) : (
      <p className="p-4 text-sm text-slate-500">No positions yet.</p>
    );
  }

  return (
    <form action={action} onSubmit={() => setDirty(false)}>
      <input type="hidden" name="personId" value={personId} />
      <input type="hidden" name="levelsSent" value="1" />
      {[...levels].map((l) => (
        <input key={l} type="hidden" name="levels" value={l} />
      ))}
      {[...picked].map((p) => (
        <span key={p}>
          <input type="hidden" name="positionIds" value={p} />
          {RATE_KINDS.map((k) => (
            <input key={k} type="hidden" name={`${RATE_FIELD[k]}-${p}`} value={rateText[`${k}-${p}`] ?? ""} />
          ))}
        </span>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={everything} onChange={selectAll} className="h-4 w-4 accent-brand" />
          Select all
        </label>
        <span className="text-xs text-slate-500">Check a position, then pick its show levels.</span>
      </div>

      <ul className="divide-y divide-slate-100">
        {positions.map((p) => {
          const on = picked.has(p.id);
          const isOpen = on && open.has(p.id);
          const mine = levelsOf(p);
          const allLevels = mine.length === showTypes.length;
          return (
            <li key={p.id}>
              <div className="flex items-center gap-2 px-4 py-2">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => togglePosition(p)}
                  className="h-4 w-4 shrink-0 accent-brand"
                  aria-label={p.name}
                />
                <button
                  type="button"
                  disabled={!on}
                  onClick={() => {
                    const next = new Set(open);
                    if (isOpen) next.delete(p.id);
                    else next.add(p.id);
                    setOpen(next);
                  }}
                  aria-expanded={isOpen}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm disabled:cursor-default"
                >
                  <span className={`shrink-0 ${on ? "font-medium" : "text-slate-600"}`}>{p.name}</span>
                  {on && (
                    <span className={`min-w-0 truncate text-xs ${mine.length ? "text-slate-500" : "text-amber-700"}`}>
                      {mine.length === 0
                        ? "Pick show levels"
                        : allLevels
                          ? "All show levels"
                          : mine.length <= 2
                            ? mine.map((t) => t.name).join(", ")
                            : `${mine.length} show levels`}
                    </span>
                  )}
                  {on && (
                    <span className="ml-auto">
                      <Chevron open={isOpen} />
                    </span>
                  )}
                </button>
                {on && p.hourlyOnly && rateBox(p, "hourly", `${p.name} hourly rate`)}
              </div>
              {isOpen && (
                <div className="mx-4 mb-3 rounded-lg border border-slate-200 bg-slate-50/70 py-1">
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Show levels</span>
                    <button type="button" onClick={() => toggleAllLevels(p)} className="text-xs font-medium text-brand hover:underline">
                      {allLevels ? "Clear all" : "Select all"}
                    </button>
                  </div>
                  <ul>
                    {showTypes.map((t) => {
                      const checked = levels.has(levelKey(p.id, t.id));
                      return (
                        <li key={t.id} className="flex items-center gap-3 px-3 py-1.5">
                          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                            <input type="checkbox" checked={checked} onChange={() => toggleLevel(p, t.id)} className="h-4 w-4 accent-brand" />
                            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${showColor(t.color).dot}`} aria-hidden />
                            <span className="truncate">{t.name}</span>
                            {!p.usedBy.includes(t.id) && <span className="shrink-0 text-[11px] text-slate-500">not on its games yet</span>}
                          </label>
                          {checked && !p.hourlyOnly && rateBox(p, t.basis, `${p.name} ${rateKindLabel(t.basis).toLowerCase()} rate (${t.name})`)}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save assignments"}
        </button>
        {dirty ? (
          <span className="text-xs text-amber-700">Unsaved changes</span>
        ) : state?.error ? (
          <span className="text-xs text-red-700" role="alert">
            {state.error}
          </span>
        ) : state?.ok ? (
          <span className="text-xs text-emerald-700" role="status">
            {state.ok}
          </span>
        ) : null}
        <span className="basis-full text-xs text-slate-500">
          They can be crewed in a position only on its checked show levels. Linear and football show types pay their own rate per game; videoboard
          show types pay the VB rate per hour, {ownRateName()} the {ownRateName()} rate per hour, and the rest the Digital rate per hour. Show types
          with the same kind of pay share one rate.
        </span>
      </div>
    </form>
  );
}
