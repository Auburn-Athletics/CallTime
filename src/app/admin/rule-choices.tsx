"use client";

import { useActionState, useState } from "react";
import { saveRuleChoices, saveTabNamesForm } from "./actions";
import { MAX_TAB_NAME, TABS, type TabKey, type TabNames } from "@/lib/tab-names";

type Result = { error?: string; ok?: string } | null;
export type Choice = { value: string; label: string };
export type RuleField = { name: string; label: string; value: string; choices: Choice[] };

function Saved({ state }: { state: Result }) {
  if (state?.error)
    return (
      <span className="text-sm text-red-700" role="alert">
        {state.error}
      </span>
    );
  if (state?.ok)
    return (
      <span className="text-sm text-emerald-700" role="status">
        {state.ok}
      </span>
    );
  return null;
}

/**
 * One or more of the round 3 rules (Jake, 2026-11-01) as dropdowns with one Save button.
 * Each dropdown is keyed on its saved value, so it shows the new value after saving (React resets forms).
 */
export function RuleChoices({ fields }: { fields: RuleField[] }) {
  const [state, action, pending] = useActionState(saveRuleChoices, null);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      {fields.map((f) => (
        <label key={f.name} className="text-sm">
          <span className="label">{f.label}</span>
          <select key={f.value} name={f.name} defaultValue={f.value} className="input w-auto">
            {f.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className="btn-secondary" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </button>
      <Saved state={state} />
    </form>
  );
}

/**
 * Admin settings › Customization › Tab Names: pick a tab from the dropdown, then its box appears (Jake, 2026-11-03;
 * every tab had its own box before). Every tab's name is still sent, so saving one never clears another. Blank keeps
 * CallTime's name.
 */
export function TabNamesForm({ names }: { names: TabNames }) {
  const [state, action, pending] = useActionState(saveTabNamesForm, null);
  const [picked, setPicked] = useState<TabKey | "">("");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(TABS.map((t) => [t.key, names[t.key] ?? ""])));
  // After a save the page sends the saved names back; show them.
  const savedKey = JSON.stringify(names);
  const [seen, setSeen] = useState(savedKey);
  if (seen !== savedKey) {
    setSeen(savedKey);
    setValues(Object.fromEntries(TABS.map((t) => [t.key, names[t.key] ?? ""])));
  }
  const tab = TABS.find((t) => t.key === picked);
  const renamed = TABS.filter((t) => names[t.key] && names[t.key] !== t.label);
  return (
    <form action={action} className="space-y-3">
      {TABS.filter((t) => t.key !== picked).map((t) => (
        <input key={t.key} type="hidden" name={t.key} value={values[t.key]} />
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="label">Tab</span>
          <select value={picked} onChange={(e) => setPicked(e.target.value as TabKey | "")} className="input w-auto">
            <option value="">Pick a tab to rename</option>
            {TABS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
                {names[t.key] && names[t.key] !== t.label ? ` (now ${names[t.key]})` : ""}
              </option>
            ))}
          </select>
        </label>
        {tab && (
          <label className="text-sm">
            <span className="label">New name for {tab.label}</span>
            <input
              name={tab.key}
              value={values[tab.key]}
              onChange={(e) => setValues({ ...values, [tab.key]: e.target.value })}
              placeholder={tab.label}
              maxLength={MAX_TAB_NAME}
              className="input w-56"
              // eslint-disable-next-line jsx-a11y/no-autofocus -- it appears when the person asks for it (opens the box, presses Edit or sends the code), so focus moves to it
              autoFocus
            />
          </label>
        )}
        {tab && (
          <button className="btn-secondary" disabled={pending}>
            {pending ? "Saving…" : "Save Tab Name"}
          </button>
        )}
        <Saved state={state} />
      </div>
      {renamed.length > 0 && <p className="text-xs text-slate-500">Renamed: {renamed.map((t) => `${t.label} → ${names[t.key]}`).join(", ")}</p>}
    </form>
  );
}
