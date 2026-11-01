"use client";

import { useActionState } from "react";
import { saveRuleChoices, saveTabNamesForm } from "./actions";
import { MAX_TAB_NAME, TABS, type TabNames } from "@/lib/tab-names";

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

/** Admin settings › Customization › Tab Names: a box for each tab; blank keeps CallTime's name. */
export function TabNamesForm({ names }: { names: TabNames }) {
  const [state, action, pending] = useActionState(saveTabNamesForm, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {TABS.map((t) => (
          <label key={t.key} className="text-sm">
            <span className="label">{t.label}</span>
            <input
              key={names[t.key] ?? ""}
              name={t.key}
              defaultValue={names[t.key] ?? ""}
              placeholder={t.label}
              maxLength={MAX_TAB_NAME}
              className="input"
            />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-secondary" disabled={pending}>
          {pending ? "Saving…" : "Save Tab Names"}
        </button>
        <Saved state={state} />
      </div>
    </form>
  );
}
