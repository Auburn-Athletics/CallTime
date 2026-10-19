// Colors for the tab bars (Admin settings). Shared by the server and the color picker.

export const DEFAULT_NAV_COLOR = "#13294b";

export const NAV_COLOR_CHOICES = [
  { name: "Navy", hex: "#13294b" },
  { name: "Blue", hex: "#1d4ed8" },
  { name: "Sky", hex: "#0369a1" },
  { name: "Teal", hex: "#0f766e" },
  { name: "Green", hex: "#15803d" },
  { name: "Orange", hex: "#dd550c" },
  { name: "Red", hex: "#b91c1c" },
  { name: "Maroon", hex: "#7f1d1d" },
  { name: "Purple", hex: "#6d28d9" },
  { name: "Charcoal", hex: "#334155" },
  { name: "Black", hex: "#111111" },
  { name: "White", hex: "#ffffff" },
];

/** "#abc" or "abc123" → "#aabbcc" / "#abc123"; null if it isn't a hex color. */
export function normalizeHex(input: string) {
  let v = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{3}$/.test(v)) v = [...v].map((c) => c + c).join("");
  return /^[0-9a-f]{6}$/.test(v) ? `#${v}` : null;
}

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

/**
 * Dark text on light colors, white text on dark ones: whichever has more
 * contrast, so a middle color like orange gets dark text (WCAG AA).
 */
export const textOn = (hex: string) =>
  1.05 / (luminance(hex) + 0.05) >= (luminance(hex) + 0.05) / (luminance("#0f172a") + 0.05) ? "#ffffff" : "#0f172a";

/** The WCAG contrast ratio of two colors (1–21). */
export const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Text for a button colored opposite to the bar it sits on: the bar's own color when it reads easily (7:1), else plain white or dark. */
export const pillText = (bar: string, pill: string) => (contrast(bar, pill) >= 7 ? bar : textOn(pill));

/** How well white text reads on this color (WCAG contrast ratio, 1–21). */
export const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

/**
 * The color, darkened just enough for white text on it (and for it as text on
 * white) to read: buttons, links and selected tabs take the department's
 * colors (Jake, 2026-10-15), and a light pick like white or yellow would vanish.
 */
export function readableOnWhite(hex: string, min = 4.5) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let keep = 1; keep > 0; keep -= 0.05) {
    const out = `#${[r, g, b]
      .map((c) =>
        Math.round(c * keep)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
    if (contrastWithWhite(out) >= min) return out;
  }
  return "#000000";
}
