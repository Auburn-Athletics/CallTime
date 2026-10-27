"use client";

import { useEffect, useState } from "react";
import { THEME_EVENT, THEME_KEY, type Theme } from "@/lib/theme";

const CHOICES: { id: Theme; label: string }[] = [
  { id: "system", label: "Match My Device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** Profile › Appearance: dark mode, saved on this device. */
export function Appearance() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      setTheme((localStorage.getItem(THEME_KEY) as Theme) || "system");
    } catch {}
  }, []);
  const pick = (t: Theme) => {
    setTheme(t);
    try {
      if (t === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, t);
    } catch {}
    window.dispatchEvent(new Event(THEME_EVENT));
  };
  return (
    <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
      {CHOICES.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={theme === c.id}
          onClick={() => pick(c.id)}
          className={`rounded-md px-2 py-1.5 font-medium ${theme === c.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}
