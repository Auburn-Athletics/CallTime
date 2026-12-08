// Position Checklists (Jake, 2026-12-08): the shape of a checklist and the key that remembers a tick.

export type ChecklistItem = {
  text: string;
  /** Small grey text after the item, like "4:30 until air". */
  hint?: string;
  /** 0 for a main line, 1 and 2 for lines nested under it. */
  level: number;
  /** False for a plain line of information (nothing to tick). */
  check: boolean;
};
export type ChecklistSection = {
  heading: string;
  /** A box to type your own notes, from sheets with a "Notes" heading. */
  notes?: boolean;
  items: ChecklistItem[];
};
/** Which show types a checklist is for: A1 has one for linear and one for digital; the rest use "any". */
export type ChecklistVariant = "any" | "linear" | "digital";

/** Stable id for an item's text, so a tick survives when a new upload leaves that line unchanged. */
export function itemKey(sectionHeading: string, text: string): string {
  const s = `${sectionHeading}|${text}`.toLowerCase().replace(/\s+/g, " ").trim();
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
export const noteKey = (sectionHeading: string) => `note-${itemKey(sectionHeading, "notes")}`;

/** Every tickable item with its key. */
export function checkableItems(sections: ChecklistSection[]): { key: string; item: ChecklistItem }[] {
  return sections.flatMap((s) => s.items.filter((i) => i.check).map((item) => ({ key: itemKey(s.heading, item.text), item })));
}
