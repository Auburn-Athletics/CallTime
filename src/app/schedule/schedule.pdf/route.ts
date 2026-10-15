import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { getBranding } from "@/lib/settings";
import { readableOnWhite } from "@/lib/colors";
import { atLeast, viewer } from "@/lib/permissions";
import { scheduleForExport } from "@/lib/schedule-export";
import { dayKey, formatDay, formatShortDay, formatTime, nowLocal } from "@/lib/time";

// Landscape US Letter, in points.
const W = 792;
const H = 612;
const M = 36;
const ROW = 15;
const COLS = [
  { label: "Position", x: 0, w: 210 },
  { label: "Employee", x: 210, w: 230 },
  { label: "Call", x: 440, w: 80 },
  { label: "End", x: 520, w: 80 },
  { label: "Status", x: 600, w: 120 },
];
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.39, 0.45, 0.55);
const LINE = rgb(0.89, 0.91, 0.94);
const STATE_COLOR = {
  Published: rgb(0.02, 0.47, 0.34),
  "Not published": rgb(0.71, 0.33, 0.04),
  "Open shift": rgb(0.01, 0.41, 0.63),
  Open: rgb(0.73, 0.11, 0.11),
};

const hexColor = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/**
 * Schedule › Tools › Save as PDF (Jake, 2026-10-15): the games and crews in
 * view as a downloadable PDF, a day at a time, sideways on Letter paper.
 */
export async function GET(req: Request) {
  if (!atLeast(await viewer(), "scheduler")) return new Response("Sign in as a scheduler or administrator to save the schedule.", { status: 403 });
  const [{ from, last, range, narrowed, games }, branding] = await Promise.all([scheduleForExport(new URL(req.url).searchParams), getBranding()]);
  const brand = hexColor(readableOnWhite(branding.navColor));

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Schedule ${range}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  // The built-in fonts only cover Western European letters; anything else prints as "?".
  const ok = new Map<string, boolean>();
  const safe = (f: PDFFont, s: string) =>
    [...s]
      .map((ch) => {
        if (!ok.has(ch))
          try {
            f.widthOfTextAtSize(ch, 10);
            ok.set(ch, true);
          } catch {
            ok.set(ch, false);
          }
        return ok.get(ch) ? ch : "?";
      })
      .join("");
  const fit = (f: PDFFont, s: string, size: number, width: number) => {
    let t = safe(f, s);
    if (f.widthOfTextAtSize(t, size) <= width) return t;
    while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };

  let page: PDFPage;
  let y = 0;
  const text = (s: string, x: number, size: number, f = font, color = INK, width = W - 2 * M - x + M) =>
    page.drawText(fit(f, s, size, width), { x, y, size, font: f, color });
  const newPage = () => {
    page = pdf.addPage([W, H]);
    y = H - M - 16;
    text("Schedule", M, 18, bold);
    text(range, M + 100, 12, font, MUTED);
    y -= 16;
    if (narrowed.length) {
      text(narrowed.join(" · "), M, 9, font, MUTED);
      y -= 12;
    }
    y -= 6;
  };
  // Starts a new page unless `need` points still fit above the footer.
  const room = (need: number) => {
    if (y - need < M + 20) newPage();
  };
  newPage();

  if (!games.length) text("No games in these dates.", M, 11, font, MUTED);
  let day = "";
  for (const g of games) {
    const shifts = g.shifts;
    // A game's heading and table header stay with at least its first row.
    if (dayKey(g.callTime) !== day) {
      day = dayKey(g.callTime);
      room(ROW * 5);
      y -= 6;
      page!.drawRectangle({ x: M, y: y - 4, width: W - 2 * M, height: 18, color: brand });
      text(formatDay(`${day} 00:00:00`), M + 6, 11, bold, rgb(1, 1, 1));
      y -= 22;
    } else room(ROW * 4);
    text(g.title, M, 11, bold, INK, 330);
    const details = [
      g.showTypeName,
      g.venue,
      `Call ${formatTime(g.callTime)}`,
      g.startsAt !== g.callTime && `On air ${formatTime(g.startsAt)}`,
      `End ${formatTime(g.endsAt)}`,
    ]
      .filter(Boolean)
      .join(" · ");
    text(details, M + 340, 9, font, MUTED, W - 2 * M - 340);
    y -= ROW;
    for (const c of COLS) text(c.label.toUpperCase(), M + c.x, 7.5, bold, MUTED, c.w - 6);
    y -= 4;
    page!.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: LINE });
    y -= ROW - 4;
    if (!shifts.length) {
      text("No positions yet.", M, 9, font, MUTED);
      y -= ROW;
    }
    for (const s of shifts) {
      room(ROW);
      text(s.positionName, M + COLS[0].x, 9.5, font, INK, COLS[0].w - 6);
      text(s.personName ?? "—", M + COLS[1].x, 9.5, font, s.personName ? INK : MUTED, COLS[1].w - 6);
      text(formatTime(s.startsAt), M + COLS[2].x, 9.5, font, INK, COLS[2].w - 6);
      text(formatTime(s.endsAt), M + COLS[3].x, 9.5, font, INK, COLS[3].w - 6);
      text(s.state, M + COLS[4].x, 9, font, STATE_COLOR[s.state], COLS[4].w - 6);
      y -= ROW;
    }
    y -= 8;
  }

  const pages = pdf.getPages();
  const printed = nowLocal();
  pages.forEach((p, i) =>
    p.drawText(safe(font, `Page ${i + 1} of ${pages.length} · Saved ${formatShortDay(printed)}, ${printed.slice(0, 4)} at ${formatTime(printed)}`), {
      x: M,
      y: M - 14,
      size: 8,
      font,
      color: MUTED,
    }),
  );
  const bytes = await pdf.save();
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="schedule-${from}-to-${last}.pdf"` },
  });
}
