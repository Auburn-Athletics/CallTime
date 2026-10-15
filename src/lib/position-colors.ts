// Who's Working Today gives each position its own color (Jake, 2026-10-15) so
// the groups are easy to tell apart. Colors follow the position order, so
// positions next to each other never share one. Class names are written out in
// full so Tailwind includes them.
const PALETTE = [
  { head: "bg-sky-50 text-sky-900 border-l-sky-500", count: "bg-sky-100 text-sky-800" },
  { head: "bg-emerald-50 text-emerald-900 border-l-emerald-500", count: "bg-emerald-100 text-emerald-800" },
  { head: "bg-amber-50 text-amber-900 border-l-amber-500", count: "bg-amber-100 text-amber-800" },
  { head: "bg-violet-50 text-violet-900 border-l-violet-500", count: "bg-violet-100 text-violet-800" },
  { head: "bg-rose-50 text-rose-900 border-l-rose-500", count: "bg-rose-100 text-rose-800" },
  { head: "bg-teal-50 text-teal-900 border-l-teal-500", count: "bg-teal-100 text-teal-800" },
  { head: "bg-orange-50 text-orange-900 border-l-orange-500", count: "bg-orange-100 text-orange-800" },
  { head: "bg-indigo-50 text-indigo-900 border-l-indigo-500", count: "bg-indigo-100 text-indigo-800" },
  { head: "bg-lime-50 text-lime-900 border-l-lime-600", count: "bg-lime-100 text-lime-800" },
  { head: "bg-fuchsia-50 text-fuchsia-900 border-l-fuchsia-500", count: "bg-fuchsia-100 text-fuchsia-800" },
] as const;

/** Colors for every position, keyed by id, from the positions in their usual order. */
export function positionColors(ordered: { id: number }[]) {
  return new Map(ordered.map((p, i) => [p.id, PALETTE[i % PALETTE.length]]));
}
export const NO_POSITION_COLOR = { head: "bg-slate-50 text-slate-700 border-l-slate-300", count: "bg-slate-100 text-slate-600" };
