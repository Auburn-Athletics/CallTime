"use client";

import { useState } from "react";
import { searchSettings } from "@/lib/admin-index";

/** The search box on Admin settings (Jake, 2026-11-01): type a word, tap a setting to go to it. */
export function SettingsSearch() {
  const [q, setQ] = useState("");
  const found = searchSettings(q).slice(0, 8);
  return (
    <div className="relative mb-4 max-w-md">
      <label className="sr-only" htmlFor="settings-search">
        Search settings
      </label>
      <input
        id="settings-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setQ("");
        }}
        placeholder="Search settings, like “hour limit” or “logo”"
        autoComplete="off"
        className="input"
      />
      {q.trim() && (
        <ul className="card absolute z-20 mt-1 w-full divide-y divide-slate-100 overflow-hidden shadow-lg" role="list">
          {found.length ? (
            found.map((e) => (
              <li key={e.href}>
                {/* A plain link: Next's Link didn't follow an address with both ?section= and a #section. */}
                <a href={e.href} className="block px-4 py-2.5 hover:bg-slate-50">
                  <span className="block text-sm font-medium">{e.title}</span>
                  <span className="block text-xs text-slate-500">{e.where}</span>
                </a>
              </li>
            ))
          ) : (
            <li className="px-4 py-3 text-sm text-slate-500">No setting matches &ldquo;{q.trim()}&rdquo;. Try another word.</li>
          )}
        </ul>
      )}
    </div>
  );
}
