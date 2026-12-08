import type { ChecklistItem, ChecklistSection } from "./checklist-types";

// Reading an uploaded checklist (Jake, 2026-12-08): a PDF or a Word document becomes headings and lines to tick.
// The upload page shows the result first so an administrator can check it before it goes live.

export type ParsedChecklist = {
  title: string;
  sections: ChecklistSection[];
  /** Things the administrator should look at before approving. */
  warnings: string[];
};

/** One printed line of a document: its text, where it starts, and what the document's own bullet or box looked like. */
export type Line = { text: string; x: number; y: number; size: number; marker: boolean; markerX?: number; hint?: string };

// Some of the PDFs save "ti", "tt" and "ft" as another character, which comes out as "Rou4ng" or "aNer". The known ones are put right;
// anything else that looks odd is pointed out on the upload page.
const KNOWN_FIXES: [RegExp, string | ((m: string) => string)][] = [
  [/\bANributes\b/g, "Attributes"],
  [/\bBoOom\b/g, "Bottom"],
  [/\bShuHer\b/g, "Shutter"],
  [/\baNer\b/g, "after"],
  [/\bverEcal\b/g, "vertical"],
  [/\bshiNing\b/g, "shifting"],
  [/\boNicials?\b/g, (m: string) => (m.endsWith("s") ? "officials" : "official")],
  [/\boS\b/g, "off"],
  [/\bANer\b/g, "After"],
];

export function fixText(raw: string): string {
  let t = raw.normalize("NFKC").replace(/[​-‏⁠﻿]/g, "");
  for (const [re, to] of KNOWN_FIXES) t = t.replace(re, to as string);
  // "Rou4ng", "Mul4views", "S4ll", "produc>on": a 4 or > between letters stands for "ti".
  t = t.replace(/(?<=[A-Za-z])[4>](?=[a-z])/g, "ti");
  // "E%ects": a % between letters stands for "ff".
  t = t.replace(/(?<=[A-Za-z])%(?=[a-z])/g, "ff");
  return t.replace(/\s+/g, " ").trim();
}

/** Words that still look like a wrong character (a capital in the middle of a word, a digit among letters). */
const KNOWN_NAMES = /^(ClearCom|QLab|DreamCatcher|BreakClock|DataLinq|AWAYvsHOME|AwayTeam)$/i;
export function oddWords(text: string): string[] {
  return (text.match(/[A-Za-z][A-Za-z0-9]*/g) ?? [])
    .filter((w) => !KNOWN_NAMES.test(w))
    .filter((w) => /[a-z][A-Z]/.test(w) || /[A-Za-z][0-9]+[A-Za-z]/.test(w) || /\b[A-Za-z]+[>]/.test(w));
}

const words = (s: string) => s.split(/\s+/).filter(Boolean);
const caps = (s: string) => /[A-Z]/.test(s) && !/[a-z]/.test(s);

/** A line that starts a new part of the sheet. */
function headingLike(l: Line, base: number): boolean {
  const t = l.text;
  if (l.marker || t.length > 70) return false;
  if (l.size >= base * 1.15) return true;
  if (/^\d+\.\s+\S/.test(t) && caps(t.replace(/^\d+\.\s+/, ""))) return true;
  if (t.endsWith(":") && words(t).length <= 6) return true;
  if (caps(t) && words(t).length <= 5 && !/\d{2,}/.test(t)) return true;
  return false;
}

/** Plain title-like words ("Postgame") that start a part of a sheet with markers. */
const shortHeading = (t: string) => words(t).length <= 2 && /^[A-Z][A-Za-z-]+( [A-Za-z-]+)?$/.test(t);

/** Turns printed lines (top to bottom) into a checklist. */
export function structure(lines: Line[], fileTitle: string): ParsedChecklist {
  const warnings: string[] = [];
  const kept = lines.filter((l) => l.text);
  if (!kept.length) return { title: fileTitle, sections: [], warnings: ["Nothing readable was found in this file."] };
  // The usual size of a line, and whether the sheet uses bullets or boxes.
  const sizes = kept.map((l) => Math.round(l.size * 2) / 2).sort((a, b) => a - b);
  const base = sizes[Math.floor(sizes.length / 2)];
  const markerStyle = kept.filter((l) => l.marker).length >= 3;
  const xs = kept.filter((l) => !l.marker && l.size < base * 1.15).map((l) => Math.round(l.x));
  const tally = new Map<number, number>();
  for (const x of xs) tally.set(x, (tally.get(x) ?? 0) + 1);
  const mainX = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
  // Bullet columns, left to right, give the nesting level.
  const columns: number[] = [];
  for (const x of kept
    .filter((l) => l.marker)
    .map((l) => l.markerX ?? l.x)
    .sort((a, b) => a - b))
    if (!columns.length || x - columns[columns.length - 1] > 6) columns.push(x);
  const levelOf = (l: Line) =>
    l.marker
      ? Math.min(
          2,
          columns.findIndex((c) => Math.abs(c - (l.markerX ?? l.x)) <= 6),
        )
      : 0;

  let title = "";
  const sections: ChecklistSection[] = [];
  const ensure = () => {
    if (!sections.length) sections.push({ heading: "", items: [] });
    return sections[sections.length - 1];
  };
  let prev: Line | null = null;
  let last: ChecklistItem | null = null;
  let afterHeading = false;
  const dropped: string[] = [];
  for (const l of kept) {
    const gap = prev ? prev.y - l.y : 0;
    const sameFlow = !!prev && gap > -1 && gap <= base * 1.45 + 0.5;
    if (/_{4,}/.test(l.text)) {
      const rest = l.text.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
      if (rest) dropped.push(rest);
      prev = l;
      continue;
    }
    // The title is the first line; a "Checklist" line near the top is the title too.
    if (!title && sections.length === 0 && !l.marker) {
      title = l.text;
      prev = l;
      continue;
    }
    // In a sheet with no bullets, a line that starts left of the usual column carries on from the line above ("hanging" lines).
    if (!markerStyle && last && prev && l.x < mainX - 10 && l.size < base * 1.15 && gap > -1 && gap <= base * 2.2) {
      last.text = `${last.text} ${l.text}`.trim();
      prev = l;
      continue;
    }
    const heading = headingLike(l, base);
    if (heading && !(afterHeading && caps(l.text) && !l.text.endsWith(":"))) {
      const sec: ChecklistSection = {
        heading: l.text
          .replace(/^\d+\.\s+/, "")
          .replace(/:$/, "")
          .trim(),
        items: [],
      };
      if (/\bnotes\b/i.test(sec.heading)) sec.notes = true;
      sections.push(sec);
      last = null;
      afterHeading = true;
      prev = l;
      continue;
    }
    const marker = l.marker;
    // A line that carries on from the one above it: no bullet of its own, close below it.
    const wraps = !marker && last && sameFlow && (last.check || /^[a-z(]/.test(l.text));
    if (wraps && last) {
      last.text = `${last.text} ${l.text}`.trim();
      if (l.hint && !last.hint) last.hint = l.hint;
      prev = l;
      continue;
    }
    afterHeading = false;
    if (!marker && markerStyle) {
      // In a sheet of bullets, a short capitalised line on its own starts a part ("Postgame"); the rest is information.
      if (shortHeading(l.text) && !l.text.endsWith(".")) {
        sections.push({ heading: l.text, items: [] });
        last = null;
        afterHeading = true;
      } else {
        const item: ChecklistItem = { text: l.text, level: 0, check: false };
        ensure().items.push(item);
        // Information lines can wrap too; the next close line carries on from it.
        last = item;
      }
      prev = l;
      continue;
    }
    // A column header row of a table ("TASK TIMING INITIAL") has nothing to do.
    if (!markerStyle && /^(task|timing|initial)(( · |\s+)(task|timing|initial))*$/i.test(l.text)) {
      prev = l;
      continue;
    }
    const item: ChecklistItem = { text: l.text, level: levelOf(l), check: true };
    if (l.hint) item.hint = l.hint;
    if (!markerStyle && Math.abs(l.x - mainX) > 40) item.check = false;
    ensure().items.push(item);
    last = item;
    prev = l;
  }
  for (const s of sections) for (const i of s.items) i.text = i.text.replace(/\s+([,.;:)])/g, "$1");
  const out = sections.filter((s) => s.items.length || s.notes);
  if (dropped.length)
    warnings.push(
      `Left out lines to fill in by hand (ratings and signatures): ${dropped
        .map((d) => `“${d}”`)
        .join(", ")
        .slice(0, 300)}.`,
    );
  const odd = [...new Set(out.flatMap((s) => [s.heading, ...s.items.map((i) => i.text)]).flatMap(oddWords))];
  if (odd.length) warnings.push(`These words may be misspelled in the file: ${odd.slice(0, 12).join(", ")}. Check them against the original.`);
  const count = out.reduce((n, s) => n + s.items.filter((i) => i.check).length, 0);
  if (!count) warnings.push("No lines to tick were found. Check that this is the right file.");
  return { title: title || fileTitle, sections: out, warnings };
}
