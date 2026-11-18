import { PDFDocument, PDFString, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { readableOnWhite } from "@/lib/colors";
import { currentPerson } from "@/lib/session";
import { getBranding } from "@/lib/settings";
import { formatDay, nowLocal, today } from "@/lib/time";
import { verifyCode, workHistory } from "@/lib/work-history";

// Portrait US Letter, in points.
const W = 612;
const H = 792;
const M = 48;
const INK = rgb(0.06, 0.09, 0.16);
const MUTED = rgb(0.39, 0.45, 0.55);
const LINE = rgb(0.89, 0.91, 0.94);

const hexColor = (hex: string) => {
  const n = parseInt(hex.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const monthYear = (local: string) => new Date(`${local.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Profile › Download My Work History (Jake, 2026-11-17): the signed-in person's work as a one-page PDF for a résumé,
 * with a check link an employer can open to confirm it. Hours only, never pay.
 */
export async function GET(req: Request) {
  const me = await currentPerson();
  if (!me) return new Response("Sign in to download your work history.", { status: 401 });
  const [history, branding] = await Promise.all([workHistory(me.id, nowLocal(), today()), getBranding()]);
  if (!history) return new Response("Not found.", { status: 404 });
  const brand = hexColor(readableOnWhite(branding.navColor));
  const origin = (process.env.APP_URL || new URL(req.url).origin).replace(/\/$/, "");
  const checkUrl = `${origin}/verify/${verifyCode(me.id)}`;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${history.name} - Work History`);
  pdf.setAuthor(history.department);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const safe = (f: PDFFont, s: string) =>
    [...s]
      .map((ch) => {
        try {
          f.widthOfTextAtSize(ch, 10);
          return ch;
        } catch {
          return "?";
        }
      })
      .join("");
  const page: PDFPage = pdf.addPage([W, H]);
  let y = H;
  const text = (s: string, x: number, size: number, f = font, color = INK) => page.drawText(safe(f, s), { x, y, size, font: f, color });
  const wrap = (s: string, size: number, width: number, f = font) => {
    const lines: string[] = [];
    let line = "";
    for (const word of safe(f, s).split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };

  // Header band in the department's color.
  page.drawRectangle({ x: 0, y: H - 132, width: W, height: 132, color: brand });
  y = H - 52;
  text(history.department.toUpperCase(), M, 11, bold, rgb(1, 1, 1));
  y -= 34;
  text(history.name, M, 26, bold, rgb(1, 1, 1));
  y -= 22;
  text("Sports Production Work History", M, 12, font, rgb(0.92, 0.94, 0.97));

  // The numbers.
  y = H - 132 - 46;
  const since = history.first ? `${monthYear(history.first)}${history.last && history.active ? " to now" : history.last ? ` to ${monthYear(history.last)}` : ""}` : "No shifts yet";
  const tiles: [string, string][] = [
    [String(history.games), "Games"],
    [String(history.shifts), "Shifts"],
    [String(history.hours), "Hours"],
  ];
  const tileW = (W - 2 * M) / 3;
  tiles.forEach(([n, label], i) => {
    page.drawText(n, { x: M + i * tileW, y, size: 28, font: bold, color: brand });
    page.drawText(label.toUpperCase(), { x: M + i * tileW, y: y - 16, size: 9, font: bold, color: MUTED });
  });
  y -= 40;
  text(since, M, 11, font, MUTED);
  y -= 18;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: LINE });
  y -= 26;

  const section = (title: string, items: string[]) => {
    if (!items.length || y < 140) return;
    text(title.toUpperCase(), M, 10, bold, brand);
    y -= 16;
    for (const line of wrap(items.join("  ·  "), 11, W - 2 * M)) {
      if (y < 120) break;
      text(line, M, 11);
      y -= 15;
    }
    y -= 14;
  };
  const counted = (rows: { name?: string; label?: string; count: number }[], unit: string) =>
    rows.map((r) => `${r.name ?? r.label} (${r.count} ${r.count === 1 ? unit : `${unit}s`})`);
  section("Positions", counted(history.positions, "shift"));
  section("Sports", counted(history.sports, "game"));
  section("Productions", counted(history.showTypes, "game"));
  section("Certifications", history.certifications);
  section("Achievements", history.achievements);

  // Footer: when it was made and how to check it.
  y = 74;
  page.drawLine({ start: { x: M, y: y + 18 }, end: { x: W - M, y: y + 18 }, thickness: 1, color: LINE });
  text(`Made ${formatDay(`${today()} 00:00:00`)} from ${history.department}'s CallTime records.`, M, 9, font, MUTED);
  y -= 14;
  text("To confirm this record, open:", M, 9, font, MUTED);
  y -= 13;
  text(checkUrl, M, 9, bold, INK);
  const link = pdf.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [M, y - 2, M + bold.widthOfTextAtSize(safe(bold, checkUrl), 9), y + 9],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(checkUrl) },
  });
  page.node.addAnnot(pdf.context.register(link));

  const bytes = await pdf.save();
  const file = `work-history-${history.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${file}"`, "Cache-Control": "private, no-store" },
  });
}
