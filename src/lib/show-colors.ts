// Colors a department can give a show type. Class names are written out in
// full so Tailwind includes them.
export const SHOW_TYPE_COLORS = ["blue", "violet", "orange", "emerald", "rose", "amber", "teal", "slate"] as const;
export type ShowTypeColor = (typeof SHOW_TYPE_COLORS)[number];

export const SHOW_COLOR_CLASSES: Record<ShowTypeColor, { dot: string; chip: string; edge: string }> = {
  blue: { dot: "bg-blue-500", chip: "bg-blue-50 text-blue-800 ring-blue-200", edge: "border-l-blue-500" },
  violet: { dot: "bg-violet-500", chip: "bg-violet-50 text-violet-800 ring-violet-200", edge: "border-l-violet-500" },
  orange: { dot: "bg-orange-500", chip: "bg-orange-50 text-orange-800 ring-orange-200", edge: "border-l-orange-500" },
  emerald: { dot: "bg-emerald-500", chip: "bg-emerald-50 text-emerald-800 ring-emerald-200", edge: "border-l-emerald-500" },
  rose: { dot: "bg-rose-500", chip: "bg-rose-50 text-rose-800 ring-rose-200", edge: "border-l-rose-500" },
  amber: { dot: "bg-amber-500", chip: "bg-amber-50 text-amber-800 ring-amber-200", edge: "border-l-amber-500" },
  teal: { dot: "bg-teal-500", chip: "bg-teal-50 text-teal-800 ring-teal-200", edge: "border-l-teal-500" },
  slate: { dot: "bg-slate-400", chip: "bg-slate-100 text-slate-700 ring-slate-200", edge: "border-l-slate-300" },
};

/** The preset hex for each, for the custom color picker's starting point. */
export const SHOW_COLOR_HEX: Record<ShowTypeColor, string> = {
  blue: "#3b82f6",
  violet: "#8b5cf6",
  orange: "#f97316",
  emerald: "#10b981",
  rose: "#f43f5e",
  amber: "#f59e0b",
  teal: "#14b8a6",
  slate: "#94a3b8",
};

// A department can also pick any color (Jake, 2026-10-21), stored as "#rrggbb". Those get classes named after
// the color, defined by showColorCss() in a <style> the root layout writes, so every place a show type's color
// shows keeps working through showColor().
export const isHexColor = (c: unknown): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);

/** A show type color from a form: a preset name or a "#rrggbb" color; anything else is slate. */
export const parseShowColor = (raw: unknown): string =>
  isHexColor(raw) ? raw.toLowerCase() : SHOW_TYPE_COLORS.includes(raw as ShowTypeColor) ? (raw as string) : "slate";

export function showColor(color: string | null | undefined): { dot: string; chip: string; edge: string } {
  if (isHexColor(color)) {
    const k = color.slice(1).toLowerCase();
    return { dot: `show-dot-${k}`, chip: `show-chip-${k}`, edge: `show-edge-${k}` };
  }
  return SHOW_COLOR_CLASSES[color && color in SHOW_COLOR_CLASSES ? (color as ShowTypeColor) : "slate"];
}

/** The CSS for the custom colors in use: a solid dot and edge, and a light chip (a dark one in dark mode). */
export function showColorCss(colors: string[]) {
  return [...new Set(colors.filter(isHexColor).map((c) => c.slice(1).toLowerCase()))]
    .map((k) => {
      const c = `#${k}`;
      return [
        `.show-dot-${k}{background-color:${c}}`,
        `.show-edge-${k}{border-left-color:${c}}`,
        `.show-chip-${k}{background-color:color-mix(in srgb,${c} 12%,white);color:color-mix(in srgb,${c} 55%,black);--tw-ring-color:color-mix(in srgb,${c} 35%,white)}`,
        `html[data-theme=dark] .show-chip-${k}{background-color:color-mix(in srgb,${c} 22%,#0f172a);color:color-mix(in srgb,${c} 45%,white);--tw-ring-color:color-mix(in srgb,${c} 45%,#0f172a)}`,
      ].join("");
    })
    .join("");
}

const holder = globalThis as unknown as { __SHOW_HEX?: string[] };
/** The custom colors show types use now, loaded with the time settings (src/db/index.ts). */
export const customShowColors = () => holder.__SHOW_HEX ?? [];
export function setCustomShowColors(colors: string[]) {
  holder.__SHOW_HEX = colors.filter(isHexColor);
}
