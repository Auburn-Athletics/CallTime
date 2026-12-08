import type { ChecklistVariant } from "./checklist-types";

// Guessing which position an uploaded checklist is for (Jake, 2026-12-08), from its title and file name. The upload page
// shows the guess so the administrator can change it; nothing is saved until they approve.

const ALIASES: [RegExp, RegExp][] = [
  [/\ba1\b/i, /\ba1\b|audio\s*1/i],
  [/\ba2\b/i, /\ba2\b|audio\s*2/i],
  [/\btd\b|technical director/i, /\btd\b|technical director/i],
  [/\btoc\b|timeout/i, /\btoc\b|time\s*out/i],
  [/xpression|\bap\b/i, /xpression|graphics|\bap\b/i],
  [/\bbug\b/i, /\bbug\b/i],
  [/field engineer/i, /field engineer/i],
  [/control room|\beic\b/i, /\beic\b|control room|engineer in charge/i],
  [/shading|\bv1\b/i, /shad|\bv1\b|video/i],
  [/replay operator/i, /replay/i],
  [/\blogger\b/i, /logger/i],
];

/** The position this file looks like it's for, or null when none (or more than one) fits. */
export function guessPosition(name: string, title: string, positions: { id: number; name: string }[]): number | null {
  const text = `${title} ${name}`.toLowerCase();
  const direct = positions.filter((p) => p.name.trim() && text.includes(p.name.trim().toLowerCase())).sort((a, b) => b.name.length - a.name.length);
  // "Assistant Director (AD)" also contains "Director": the longest name wins.
  if (direct.length) return direct[0].id;
  const hits = new Set<number>();
  for (const [inTitle, inPosition] of ALIASES) if (inTitle.test(text)) for (const p of positions) if (inPosition.test(p.name)) hits.add(p.id);
  return hits.size === 1 ? [...hits][0] : null;
}

/** Linear or Digital when the file name says so; otherwise one checklist for every show type. */
export function guessVariant(fileName: string): ChecklistVariant {
  if (/linear/i.test(fileName)) return "linear";
  if (/digital/i.test(fileName)) return "digital";
  return "any";
}
