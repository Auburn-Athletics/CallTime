"use client";

import { useActionState, useState } from "react";
import { callLength, MAX_CALL_MINUTES, MAX_CALL_RULES, parseTimes, time12, type CallRule } from "@/lib/call-rules";
import { saveCallRules } from "./actions";

type Named = { id: number; name: string };
type Draft = CallRule & { key: number; hours: string; sportsText: string; timesText: string };

/** Admin settings › Scheduling › Call Times (Jake, 2026-11-24): the rules that set each position's call from the game time. */
export function CallRulesForm({
  on,
  rules,
  saved,
  showTypes,
  positions,
  sports,
}: {
  on: boolean;
  rules: CallRule[];
  saved: boolean;
  showTypes: Named[];
  positions: Named[];
  /** Sports set up on show types, offered as you type. */
  sports: string[];
}) {
  const [state, action, pending] = useActionState(saveCallRules, null);
  const [list, setList] = useState<Draft[]>(() => rules.map((r, i) => toDraft(r, i)));
  const [next, setNext] = useState(rules.length);
  const [isOn, setOn] = useState(on);
  const set = (key: number, change: Partial<Draft>) => setList((l) => l.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const parsed = list.map(fromDraft);
  const bad = parsed.some((r) => r == null);

  return (
    <div className="space-y-4">
      <form action={action} className="space-y-4">
        <input type="hidden" name="rules" value={JSON.stringify(parsed.filter(Boolean))} />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-slate-50">
          <input type="checkbox" name="on" checked={isOn} onChange={(e) => setOn(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand" />
          <span>
            <span className="font-medium">Set call times from the game time</span>
            <span className="block text-slate-500">
              New games get each position&apos;s call time from these rules. Off: everyone on a crew starts at the call time you type.
            </span>
          </span>
        </label>

        {isOn && (
          <>
            <ul className="space-y-3">
              {list.map((r, i) => (
                <li key={r.key} className="rounded-lg border border-slate-200 p-3">
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <p className="text-sm font-medium">{summary(parsed[i], showTypes, positions)}</p>
                    <button
                      type="button"
                      onClick={() => setList((l) => l.filter((x) => x.key !== r.key))}
                      className="shrink-0 text-xs font-medium text-slate-500 hover:text-red-700"
                      aria-label={`Remove rule ${i + 1}`}
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Picks
                      label="Show types"
                      none="Any show type"
                      options={showTypes}
                      picked={r.showTypeIds}
                      onChange={(showTypeIds) => set(r.key, { showTypeIds })}
                    />
                    <Picks
                      label="Positions"
                      none="Everyone else on the crew"
                      options={positions}
                      picked={r.positionIds}
                      onChange={(positionIds) => set(r.key, { positionIds })}
                    />
                    <label>
                      <span className="label">Sports</span>
                      <input
                        value={r.sportsText}
                        onChange={(e) => set(r.key, { sportsText: e.target.value })}
                        placeholder="Any sport"
                        list="call-rule-sports"
                        className="input"
                      />
                      <span className="mt-1 block text-xs text-slate-500">Separate sports with commas.</span>
                    </label>
                    <label>
                      <span className="label">Only when the game starts at</span>
                      <input
                        value={r.timesText}
                        onChange={(e) => set(r.key, { timesText: e.target.value })}
                        placeholder="Any game time"
                        className="input"
                      />
                      <span className={`mt-1 block text-xs ${parseTimes(r.timesText) ? "text-slate-500" : "text-red-700"}`}>
                        {parseTimes(r.timesText) ? "e.g. 11:00 AM, 11:45 AM" : "Type times like 11:00 AM, 11:45 AM."}
                      </span>
                    </label>
                    <label>
                      <span className="label">Hours before game time</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={MAX_CALL_MINUTES / 60}
                        step={0.25}
                        required
                        value={r.hours}
                        onChange={(e) => set(r.key, { hours: e.target.value })}
                        className="input w-32"
                      />
                    </label>
                  </div>
                </li>
              ))}
            </ul>
            <datalist id="call-rule-sports">
              {sports.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {list.length < MAX_CALL_RULES && (
              <button
                type="button"
                onClick={() => {
                  setList((l) => [...l, toDraft({ showTypeIds: [], sports: [], positionIds: [], gameTimes: [], minutes: 120 }, next)]);
                  setNext((n) => n + 1);
                }}
                className="text-sm font-medium text-brand hover:underline"
              >
                + Add rule
              </button>
            )}
            <p className="text-xs text-slate-500">
              When more than one rule fits a position, the most specific one wins: a rule naming positions first, then one naming game times, then
              sports, then show types. Positions no rule covers start at the call time typed on the game. Schedulers can still change anyone&apos;s
              times on the game afterwards.
            </p>
          </>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={pending || (isOn && bad)}>
            {pending ? "Saving…" : "Save"}
          </button>
          {state?.ok && (
            <span className="text-sm text-emerald-700" role="status">
              {state.ok}
            </span>
          )}
          {state?.error && (
            <span className="text-sm text-red-700" role="alert">
              {state.error}
            </span>
          )}
          {isOn && bad && !state?.error && <span className="text-sm text-red-700">Fix the rules marked in red first.</span>}
        </div>
      </form>
      {saved && (
        <form action={action}>
          <input type="hidden" name="reset" value="1" />
          <button className="text-sm font-medium text-slate-500 hover:text-red-700" disabled={pending}>
            Go back to the starting rules
          </button>
        </form>
      )}
    </div>
  );
}

/** Checkboxes behind a button, so a long list of positions stays out of the way. */
function Picks({
  label,
  none,
  options,
  picked,
  onChange,
}: {
  label: string;
  none: string;
  options: Named[];
  picked: number[];
  onChange: (ids: number[]) => void;
}) {
  const names = options.filter((o) => picked.includes(o.id)).map((o) => o.name);
  return (
    <div>
      <span className="label">{label}</span>
      <details className="rounded-lg border border-slate-300 bg-white">
        <summary className="cursor-pointer px-3 py-2 text-sm">
          {names.length ? names.join(", ") : <span className="text-slate-500">{none}</span>}
        </summary>
        <div className="max-h-56 overflow-y-auto border-t border-slate-100 p-1">
          {options.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                checked={picked.includes(o.id)}
                onChange={(e) => onChange(e.target.checked ? [...picked, o.id] : picked.filter((id) => id !== o.id))}
                className="h-4 w-4 accent-brand"
              />
              {o.name}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

function toDraft(r: CallRule, key: number): Draft {
  return { ...r, key, hours: String(r.minutes / 60), sportsText: r.sports.join(", "), timesText: r.gameTimes.map(time12).join(", ") };
}

/** The rule as saved, or null when its hours or game times can't be read. */
function fromDraft(d: Draft): CallRule | null {
  const hours = Number(d.hours);
  const gameTimes = parseTimes(d.timesText);
  if (d.hours.trim() === "" || !Number.isFinite(hours) || hours < 0 || hours * 60 > MAX_CALL_MINUTES || !gameTimes) return null;
  return {
    showTypeIds: d.showTypeIds,
    positionIds: d.positionIds,
    sports: [
      ...new Set(
        d.sportsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    ],
    gameTimes,
    minutes: Math.round(hours * 60),
  };
}

/** "Videoboard, Men's Basketball, Replay: 2 hours before game time". */
function summary(r: CallRule | null, showTypes: Named[], positions: Named[]) {
  if (!r) return "Finish this rule";
  const names = (ids: number[], from: Named[]) => from.filter((o) => ids.includes(o.id)).map((o) => o.name);
  const parts = [
    names(r.showTypeIds, showTypes).join(" or ") || "Any show type",
    r.sports.join(" or "),
    names(r.positionIds, positions).join(", ") || (r.showTypeIds.length || r.sports.length ? "everyone else" : "everyone"),
    r.gameTimes.length ? `games at ${r.gameTimes.map(time12).join(" or ")}` : "",
  ].filter(Boolean);
  return `${parts.join(" · ")}: ${r.minutes ? `${callLength(r.minutes)} before game time` : "at game time"}`;
}
