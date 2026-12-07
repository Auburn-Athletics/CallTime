"use client";

import { useState, useTransition } from "react";
import { saveAccessibility } from "@/app/actions";
import { accessAttrs, ACCESS_EVENT, TEXT_SIZES, TIMER_MODES, type AccessPrefs } from "@/lib/accessibility";
import { THEME_EVENT, THEME_KEY, type Theme } from "@/lib/theme";
import { toast } from "@/components/toaster";

const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "Match My Device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** Applies the choices to this page at once, the same way the layout does when the page is drawn. */
function apply(p: AccessPrefs) {
  const el = document.documentElement;
  for (const [k, v] of Object.entries(accessAttrs(p))) {
    if (v === undefined) el.removeAttribute(k);
    else el.setAttribute(k, v);
  }
  try {
    if (p.theme === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, p.theme);
  } catch {}
  window.dispatchEvent(new Event(THEME_EVENT));
  window.dispatchEvent(new Event(ACCESS_EVENT));
}

function Choice<T extends string>({
  label,
  hint,
  value,
  options,
  onPick,
}: {
  label: string;
  hint: string;
  value: T;
  options: readonly { id: T; label: string }[];
  onPick: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="label">{label}</legend>
      <p className="mb-1.5 text-xs text-slate-600">{hint}</p>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm sm:grid-cols-4" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onPick(o.id)}
            className={`min-h-6 rounded-md px-2 py-1.5 font-medium ${value === o.id ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-300" : "text-slate-700 hover:text-slate-900"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        <span className="block text-xs text-slate-600">{hint}</span>
      </span>
    </label>
  );
}

/**
 * Profile › Accessibility Settings (Dec 7 list, Jake): Text Size, High Contrast, Dark Mode, Reduced Motion and how
 * ticking timers behave, for the signed-in person. Each change shows at once and is saved to their profile.
 */
export function AccessibilitySettings({ initial }: { initial: AccessPrefs }) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const change = (patch: Partial<AccessPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    apply(next);
    setError(null);
    start(async () => {
      const r = await saveAccessibility(next);
      if (r.error) setError(r.error);
      else toast(r.ok ?? "Saved.");
    });
  };
  return (
    <div className="space-y-5" aria-busy={pending}>
      <Choice
        label="Text Size"
        hint="Makes the words and buttons bigger on every page."
        value={prefs.textSize}
        options={TEXT_SIZES}
        onPick={(textSize) => change({ textSize })}
      />
      <Choice
        label="Dark Mode"
        hint="Light on dark, easier on the eyes at night."
        value={prefs.theme}
        options={THEMES}
        onPick={(theme) => change({ theme })}
      />
      <Toggle
        label="High Contrast"
        hint="Darker text, stronger borders and buttons that stand out more."
        on={prefs.highContrast}
        onChange={(highContrast) => change({ highContrast })}
      />
      <Toggle
        label="Reduced Motion"
        hint="Turns off animations, confetti and moving effects."
        on={prefs.reducedMotion}
        onChange={(reducedMotion) => change({ reducedMotion })}
      />
      <Choice
        label="Ticking Timers"
        hint="How the clock on your Dashboard and the countdown to your next shift update. Every timer also has its own Pause button."
        value={prefs.timers}
        options={TIMER_MODES}
        onPick={(timers) => change({ timers })}
      />
      {error && (
        <p className="text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
