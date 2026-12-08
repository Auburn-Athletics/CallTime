import JSZip from "jszip";
import { fixText, structure, type Line, type ParsedChecklist } from "./checklist-parse";

// Reading the uploaded file itself (Jake, 2026-12-08): a PDF (preferred) or a Word document.

const MARKERS = /^[-–—•⁃▪◦·o§à☐☑✓✔□-]$/;
const BOXES = /[☐☑□]/;
const MAX_BYTES = 5 * 1024 * 1024;

type PdfItem = { str: string; transform: number[]; width: number };

/** Words from one printed row of a PDF, left to right, with a space only where the file leaves a gap. */
function joinRow(items: PdfItem[]): string {
  let out = "";
  let end = -1e9;
  for (const it of items) {
    const x = it.transform[4];
    // A wide gap is a table's next column.
    if (out && x - end > 24) out += " · ";
    else if (out && x - end > 1.2 && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
    out += it.str;
    end = x + it.width;
  }
  return out;
}

export async function readPdf(bytes: Uint8Array, fileTitle: string): Promise<ParsedChecklist> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes, useSystemFonts: false, verbosity: 0 }).promise;
  const lines: Line[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 12); p++) {
    const page = await (await doc.getPage(p)).getTextContent();
    const items = (page.items as PdfItem[]).filter((i) => typeof i.str === "string" && i.str.trim() && i.transform);
    // Rows share a baseline (give or take a point), top of the page first.
    const rows: { y: number; items: PdfItem[] }[] = [];
    for (const it of [...items].sort((a, b) => b.transform[5] - a.transform[5])) {
      const row = rows.find((r) => Math.abs(r.y - it.transform[5]) <= 2);
      if (row) row.items.push(it);
      else rows.push({ y: it.transform[5], items: [it] });
    }
    for (const row of rows) {
      // A row made only of lone characters is the page's diagonal watermark spelled out one letter at a time.
      const sorted = row.items.sort((a, b) => a.transform[4] - b.transform[4]);
      // (A row of nothing but single characters, bullet aside, is that watermark.)
      if (sorted.every((it) => it.str.trim().length <= 1) && !sorted.some((it) => BOXES.test(it.str)) && sorted.length > 0) continue;
      // In a row that has real words, stray single characters are watermark too; the first column of a key table ("M", "B") is real.
      const its = sorted.filter((it, n) => {
        const t = it.str.trim();
        if (t.length > 1) return true;
        if (n === 0) return MARKERS.test(t) || (/^[A-Z]$/.test(t) && sorted.length > 1 && sorted[1].transform[4] - (it.transform[4] + it.width) > 8);
        return n === sorted.length - 1 && BOXES.test(t);
      });
      if (!its.length) continue;
      const size = Math.abs(its[0].transform[3]) || 12;
      let marker = false;
      let markerX: number | undefined;
      let rest = its;
      if (MARKERS.test(its[0].str.trim()) && its.length > 1) {
        marker = true;
        markerX = its[0].transform[4];
        rest = its.slice(1);
      }
      // A box at the end of the line (some sheets put it there).
      const tail = rest[rest.length - 1];
      if (tail && BOXES.test(tail.str.trim()) && tail.str.trim().length === 1 && rest.length > 1) {
        marker = true;
        markerX ??= rest[0].transform[4];
        rest = rest.slice(0, -1);
      }
      // A timing column ("4:30 until air") is a note on the line, not part of the words.
      let hint: string | undefined;
      const timing = rest.length > 1 ? rest[rest.length - 1] : null;
      if (timing && /^\d+:\d\d until air$/i.test(timing.str.trim())) {
        hint = timing.str.trim();
        rest = rest.slice(0, -1);
      }
      const text = fixText(joinRow(rest));
      // A single stray character on its own row is the page's diagonal watermark, not part of the checklist.
      if (text.length <= 1 && !marker) continue;
      if (!text) continue;
      lines.push({ text, x: rest[0].transform[4], y: row.y - (p - 1) * 10000, size, marker, markerX, hint });
    }
  }
  return structure(lines, fileTitle);
}

const XML_ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
/** Turns XML's &amp; style escapes back into characters, once each (so "&amp;lt;" stays "&lt;"). */
const unescapeXml = (s: string) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => XML_ENTITIES[name]);

export async function readDocx(bytes: Uint8Array, fileTitle: string): Promise<ParsedChecklist> {
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: false });
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("not a Word document");
  const xml = await entry.async("string");
  const lines: Line[] = [];
  const paragraphs = xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [];
  paragraphs.forEach((p, n) => {
    // The words are the text inside each <w:t> run; a <w:tab/> is a space.
    const runs = [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)].map((m) => (m[1] === undefined ? " " : unescapeXml(m[1])));
    const text = fixText(runs.join(""));
    if (!text) return;
    const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? "";
    const half = Number(p.match(/<w:sz w:val="(\d+)"/)?.[1]) || 22;
    const left = Number(p.match(/<w:ind [^>]*w:left="(\d+)"/)?.[1]) || 0;
    const listed = /<w:numPr>/.test(p);
    const level = Number(p.match(/<w:ilvl w:val="(\d+)"/)?.[1]) || 0;
    // Typed bullets and boxes count as list marks too.
    const typed = text.match(/^([-–•☐☑□✓o§])\s+(.+)$/);
    const heading = /^(Title|Heading)/i.test(style);
    const marker = !heading && (listed || !!typed);
    lines.push({
      text: typed && !listed ? typed[2] : text,
      x: left / 20,
      y: -n * 100,
      size: heading ? Math.max(half / 2, 16) : half / 2,
      marker,
      markerX: marker ? (listed ? level * 18 : left / 20) : undefined,
    });
  });
  return structure(lines, fileTitle);
}

export type ReadResult = { name: string; parsed?: ParsedChecklist; error?: string };

/** Reads one uploaded file, by its type. */
export async function readChecklistFile(name: string, bytes: Uint8Array): Promise<ReadResult> {
  const base = name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (bytes.byteLength > MAX_BYTES) return { name, error: "That file is over 5 MB." };
  try {
    if (/\.pdf$/i.test(name) && String.fromCharCode(...bytes.slice(0, 4)) === "%PDF") return { name, parsed: await readPdf(bytes, base) };
    if (/\.docx$/i.test(name) && bytes[0] === 0x50 && bytes[1] === 0x4b) return { name, parsed: await readDocx(bytes, base) };
    return { name, error: "Upload a PDF or a Word (.docx) file." };
  } catch (error) {
    console.error("Checklist file:", name, error);
    return { name, error: "Couldn't read that file. Try saving it as a PDF again." };
  }
}
