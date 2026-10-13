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

export function showColor(color: string | null | undefined) {
  return SHOW_COLOR_CLASSES[(color as ShowTypeColor) in SHOW_COLOR_CLASSES ? (color as ShowTypeColor) : "slate"];
}
