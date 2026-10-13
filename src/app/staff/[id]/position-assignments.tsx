"use client";

import { useActionState, useState } from "react";
import { savePositionAssignments } from "@/app/actions";
import { perHour, RATE_FIELD, RATE_KIND_LABEL, RATE_KINDS, type RateKind, type RateSet } from "@/lib/pay";
import { SHOW_COLOR_CLASSES, showColor } from "@/lib/show-colors";

type Group = {
  id: number | null;
  name: string;
  color: string | null;
  /** Which of a position's rates this show type pays (Linear, Football or hourly); the rate box under it edits that one. */
  basis: RateKind;
  /** hourlyOnly positions (Office Hours, Training) always edit the one hourly rate. */
  positions: { id: number; name: string; rates: RateSet; hourlyOnly?: boolean }[];
};

const dollars = (cents: number | null | undefined) => (cents == null ? "" : (cents / 100).toFixed(2));

/**
 * Every show type with its positions as checkboxes, like Humanity's position
 * assignments. A checked show type means they're approved to work it; a
 * checked position means they can be crewed in it, at the pay rate beside it.
 */
export function PositionAssignments({
  personId,
  groups,
  showTypeIds,
  rates,
  readOnly = false,
}: {
  personId: number;
  readOnly?: boolean;
  groups: Group[];
  showTypeIds: number[];
  rates: { positionId: number; rates: RateSet }[];
}) {
  const [state, action, pending] = useActionState(savePositionAssignments, null);
  const [types, setTypes] = useState(new Set(showTypeIds));
  const [picked, setPicked] = useState(new Set(rates.map((r) => r.positionId)));
  // Rate boxes keyed "<kind>-<position>", e.g. "linear-12".
  const [rateText, setRateText] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const g of groups) for (const p of g.positions) for (const k of RATE_KINDS) out[`${k}-${p.id}`] = dollars(p.rates[k]);
    for (const r of rates) for (const k of RATE_KINDS) out[`${k}-${r.positionId}`] = dollars(r.rates[k]);
    return out;
  });
  // Show types they're approved for start open; the rest start folded.
  const [open, setOpen] = useState(() => new Set(groups.filter((g) => (g.id ? showTypeIds.includes(g.id) : true)).map((g) => g.id)));
  const [dirty, setDirty] = useState(false);

  const allTypeIds = groups.flatMap((g) => (g.id ? [g.id] : []));
  const allPositionIds = [...new Set(groups.flatMap((g) => g.positions.map((p) => p.id)))];
  const everything = allTypeIds.every((t) => types.has(t)) && allPositionIds.every((p) => picked.has(p));
  const change = (fn: () => void) => {
    fn();
    setDirty(true);
  };

  const toggleType = (g: Group) =>
    change(() => {
      if (!g.id) return;
      const on = !types.has(g.id);
      const nextTypes = new Set(types);
      const nextPicked = new Set(picked);
      if (on) {
        nextTypes.add(g.id);
        g.positions.forEach((p) => nextPicked.add(p.id));
      } else {
        nextTypes.delete(g.id);
        // Keep positions another checked show type still uses.
        const stillUsed = new Set(groups.filter((o) => o.id && o.id !== g.id && nextTypes.has(o.id)).flatMap((o) => o.positions.map((p) => p.id)));
        g.positions.forEach((p) => !stillUsed.has(p.id) && nextPicked.delete(p.id));
      }
      setTypes(nextTypes);
      setPicked(nextPicked);
    });
  const togglePosition = (g: Group, positionId: number) =>
    change(() => {
      const next = new Set(picked);
      if (next.has(positionId)) next.delete(positionId);
      else {
        next.add(positionId);
        if (g.id) setTypes(new Set(types).add(g.id));
      }
      setPicked(next);
    });
  const selectAll = () =>
    change(() => {
      if (everything) {
        setTypes(new Set());
        setPicked(new Set());
      } else {
        setTypes(new Set(allTypeIds));
        setPicked(new Set(allPositionIds));
      }
    });

  return (
    <form action={action} onSubmit={() => setDirty(false)}>
      {/* Schedulers see what someone is set up for; only administrators change it. */}
      <fieldset disabled={readOnly}>
        <input type="hidden" name="personId" value={personId} />
        {[...types].map((t) => (
          <input key={t} type="hidden" name="showTypeIds" value={t} />
        ))}
        {[...picked].map((p) => (
          <span key={p}>
            <input type="hidden" name="positionIds" value={p} />
            {RATE_KINDS.map((k) => (
              <input key={k} type="hidden" name={`${RATE_FIELD[k]}-${p}`} value={rateText[`${k}-${p}`] ?? ""} />
            ))}
          </span>
        ))}

        <div className={`border-b border-slate-100 px-4 py-2.5 ${readOnly ? "hidden" : ""}`}>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={everything} onChange={selectAll} className="h-4 w-4 accent-brand" />
            Select all
          </label>
        </div>

        <div className="divide-y divide-slate-100">
          {groups.map((g) => {
            const key = g.id ?? 0;
            const isOpen = open.has(g.id);
            const color = showColor(g.color);
            const count = g.positions.filter((p) => picked.has(p.id)).length;
            return (
              <div key={key}>
                <div className="flex items-center gap-2 px-4 py-2.5">
                  {g.id ? (
                    <input
                      type="checkbox"
                      checked={types.has(g.id)}
                      onChange={() => toggleType(g)}
                      className="h-4 w-4 accent-brand"
                      aria-label={`Approved for ${g.name}`}
                    />
                  ) : (
                    <span className="w-4" />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const next = new Set(open);
                      if (isOpen) next.delete(g.id);
                      else next.add(g.id);
                      setOpen(next);
                    }}
                    aria-expanded={isOpen}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold"
                  >
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${g.id ? color.dot : SHOW_COLOR_CLASSES.slate.dot}`} />
                    <span className="truncate">{g.name}</span>
                    <span className="shrink-0 text-xs font-normal text-slate-500">
                      {count}/{g.positions.length}
                    </span>
                    <svg
                      viewBox="0 0 20 20"
                      className={`ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M5 8l5 5 5-5z" />
                    </svg>
                  </button>
                </div>
                {isOpen && (
                  <ul className="pb-2">
                    {g.positions.map((p) => {
                      const on = picked.has(p.id);
                      const basis = p.hourlyOnly ? "hourly" : g.basis;
                      const flat = !perHour(basis);
                      const key = `${basis}-${p.id}`;
                      return (
                        <li key={p.id} className="flex items-center gap-3 py-1.5 pr-4 pl-10">
                          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                            <input type="checkbox" checked={on} onChange={() => togglePosition(g, p.id)} className="h-4 w-4 accent-brand" />
                            <span className={`h-4 w-1 shrink-0 rounded-full ${g.id ? color.dot : SHOW_COLOR_CLASSES.slate.dot}`} aria-hidden />
                            <span className="truncate">{p.name}</span>
                          </label>
                          {on && !readOnly && (
                            <span className="relative inline-flex shrink-0 items-center">
                              <span className="pointer-events-none absolute left-2.5 text-xs text-slate-500">$</span>
                              <input
                                inputMode="decimal"
                                value={rateText[key] ?? ""}
                                onChange={(e) => change(() => setRateText({ ...rateText, [key]: e.target.value }))}
                                placeholder="0.00"
                                className={`rounded-lg border border-slate-300 py-1 pl-5 text-right text-sm tabular-nums ${flat ? "w-28 pr-12" : "w-24 pr-8"}`}
                                aria-label={`${p.name} ${p.hourlyOnly ? "hourly" : RATE_KIND_LABEL[basis].toLowerCase()} rate (${g.name})`}
                              />
                              <span className="pointer-events-none absolute right-2.5 text-xs text-slate-500">{flat ? "/game" : "/hr"}</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
      <div className={`flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 ${readOnly ? "hidden" : ""}`}>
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
          Linear and football show types pay their own rate per game; videoboard show types pay the VB rate per hour, and the rest the Digital rate
          per hour. Rates start at the position&rsquo;s rates and are used every time they&rsquo;re crewed in it.
        </span>
      </div>
    </form>
  );
}
