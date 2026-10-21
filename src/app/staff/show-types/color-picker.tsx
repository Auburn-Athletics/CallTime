"use client";

import { useState } from "react";
import { isHexColor, SHOW_COLOR_HEX, SHOW_TYPE_COLORS, type ShowTypeColor } from "@/lib/show-colors";

const title = (c: string) => c[0].toUpperCase() + c.slice(1);

/**
 * A show type's color (Jake, 2026-10-21): the preset swatches, or Custom for any color. Sends `color` as a
 * preset name or "#rrggbb". With `onPick`, each change is handed over right away.
 */
export function ShowColorPicker({ initial, onPick }: { initial: string; onPick?: (color: string) => void }) {
  const [color, setColor] = useState(initial);
  const custom = isHexColor(color);
  const pick = (c: string) => {
    setColor(c);
    onPick?.(c);
  };
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">Color</legend>
      <input type="hidden" name="color" value={color} />
      {SHOW_TYPE_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => pick(c)}
          aria-pressed={color === c}
          aria-label={title(c)}
          title={title(c)}
          className={`h-7 w-7 rounded-full ring-offset-2 ${color === c ? "ring-2 ring-slate-900" : "ring-1 ring-slate-200"}`}
          style={{ background: SHOW_COLOR_HEX[c] }}
        />
      ))}
      <label
        title="Custom color"
        className={`relative flex h-7 cursor-pointer items-center gap-1 rounded-full px-2 text-xs font-medium ring-offset-2 ${
          custom ? "ring-2 ring-slate-900" : "ring-1 ring-slate-200"
        }`}
        style={custom ? { background: color, color: "#fff", textShadow: "0 0 2px #000" } : undefined}
      >
        Custom
        <input
          type="color"
          value={custom ? color : SHOW_COLOR_HEX[(color as ShowTypeColor) in SHOW_COLOR_HEX ? (color as ShowTypeColor) : "slate"]}
          onChange={(e) => pick(e.target.value.toLowerCase())}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label="Custom color"
        />
      </label>
    </fieldset>
  );
}
