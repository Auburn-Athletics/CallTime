"use client";

import { useState } from "react";

/**
 * One show type's saved Shift Details (Jake, 2026-11-03): pick a sport from the dropdown and its boxes open below.
 * Before, every sport's template was listed under the show type.
 */
export function ShiftDetailsPicker({
  showTypeName,
  options,
  panels,
}: {
  showTypeName: string;
  options: { key: string; label: string; summary: string }[];
  panels: Record<string, React.ReactNode>;
}) {
  const [picked, setPicked] = useState("");
  const option = options.find((o) => o.key === picked);
  return (
    <div className="mt-2">
      <label className="block max-w-sm text-sm">
        <span className="sr-only">{showTypeName} Shift Details</span>
        <select value={picked} onChange={(e) => setPicked(e.target.value)} className="input">
          <option value="">Pick a sport ({options.length} saved)</option>
          {options.map((o) => (
            <option key={o.key} value={o.key}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {option && (
        <div className="mt-2 rounded-lg border border-slate-200">
          <p className="border-b border-slate-100 px-3 py-2 text-sm">
            <span className="font-medium">{option.label}</span>
            <span className="block text-slate-500">{option.summary}</span>
          </p>
          <div className="p-3">{panels[option.key]}</div>
        </div>
      )}
    </div>
  );
}
