"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export type WrapCard = { kicker: string; big: string; unit?: string; line: string };

// Each card has its own colors, like a stack of broadcast graphics.
const THEMES = [
  ["#0b1220", "#1d4ed8"],
  ["#111827", "#dc2626"],
  ["#052e2b", "#059669"],
  ["#1e1b4b", "#7c3aed"],
  ["#1c1917", "#ea580c"],
  ["#0c4a6e", "#0284c7"],
  ["#3b0764", "#c026d3"],
  ["#0b1220", "#f59e0b"],
];

/** The card as a 1080 × 1920 picture (a phone story), drawn on a canvas so it can be shared or saved. */
async function cardImage(card: WrapCard, index: number, footer: string): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = 1080;
  c.height = 1920;
  const g = c.getContext("2d");
  if (!g) return null;
  const [bg, accent] = THEMES[index % THEMES.length];
  const grad = g.createLinearGradient(0, 0, 1080, 1920);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, accent);
  g.fillStyle = grad;
  g.fillRect(0, 0, 1080, 1920);
  // Scoreboard stripes.
  g.globalAlpha = 0.08;
  g.fillStyle = "#fff";
  for (let y = 0; y < 1920; y += 48) g.fillRect(0, y, 1080, 4);
  g.globalAlpha = 1;
  await document.fonts?.ready;
  const display = getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "Arial Narrow, sans-serif";
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.font = `600 56px ${display}`;
  g.fillText(card.kicker.toUpperCase(), 90, 640);
  g.fillStyle = "#fff";
  let size = 260;
  g.font = `700 ${size}px ${display}`;
  while (g.measureText(card.big).width > 900 && size > 90) {
    size -= 10;
    g.font = `700 ${size}px ${display}`;
  }
  g.fillText(card.big, 90, 640 + size + 20);
  let y = 640 + size + 20;
  if (card.unit) {
    g.font = `600 90px ${display}`;
    y += 110;
    g.fillText(card.unit.toUpperCase(), 90, y);
  }
  g.font = "500 48px system-ui, sans-serif";
  g.fillStyle = "rgba(255,255,255,0.9)";
  y += 110;
  const words = card.line.split(" ");
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width > 900 && line) {
      g.fillText(line, 90, y);
      y += 66;
      line = w;
    } else line = next;
  }
  if (line) g.fillText(line, 90, y);
  g.font = `600 40px ${display}`;
  g.fillStyle = "rgba(255,255,255,0.7)";
  g.fillText(footer.toUpperCase(), 90, 1820);
  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

/** Semester Wrap's cards: tap or use the arrow keys to move through them; Share sends the card as a picture. */
export function WrapStory({ cards, name, department, term }: { cards: WrapCard[]; name: string; department: string; term: string }) {
  const [i, setI] = useState(0);
  const [note, setNote] = useState<string>();
  const go = useCallback((d: number) => setI((n) => Math.max(0, Math.min(cards.length - 1, n + d))), [cards.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go]);
  const card = cards[i];
  const [bg, accent] = THEMES[i % THEMES.length];

  const share = async () => {
    setNote(undefined);
    const blob = await cardImage(card, i, `${department} · ${term}`);
    if (!blob) return;
    const file = new File([blob], `semester-wrap-${i + 1}.png`, { type: "image/png" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${name}'s ${term} Wrap` });
        return;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(a.href);
    setNote("Saved the picture to your downloads.");
  };

  return (
    <div className="mx-auto max-w-md">
      {/* The page title screen readers land on; the cards themselves are pictures to share (walkthrough, Dec 7). */}
      <h1 className="sr-only">Your {term} Wrap</h1>
      <div
        className="relative flex aspect-[9/16] max-h-[78vh] w-full flex-col overflow-hidden rounded-2xl p-7 text-white shadow-lg select-none"
        style={{ background: `linear-gradient(160deg, ${bg}, ${accent})` }}
      >
        <div className="flex gap-1" aria-hidden>
          {cards.map((_, n) => (
            <span key={n} className={`h-1 flex-1 rounded-full ${n <= i ? "bg-white" : "bg-white/30"}`} />
          ))}
        </div>
        <div className="flex flex-1 flex-col justify-center" aria-live="polite">
          <p className="font-display text-xl font-semibold tracking-wide text-white/85 uppercase">{card.kicker}</p>
          <p className="mt-2 font-display text-6xl leading-none font-bold break-words sm:text-7xl">{card.big}</p>
          {card.unit && <p className="mt-1 font-display text-3xl font-semibold uppercase">{card.unit}</p>}
          <p className="mt-5 text-lg text-white/90">{card.line}</p>
        </div>
        <p className="font-display text-sm font-semibold tracking-wide text-white/70 uppercase">
          {department} · {term}
        </p>
        {/* Tap the left third to go back, anywhere else to go on. */}
        <button type="button" aria-label="Previous card" onClick={() => go(-1)} className="absolute inset-y-10 left-0 w-1/3" />
        <button type="button" aria-label="Next card" onClick={() => go(1)} className="absolute inset-y-10 right-0 w-2/3" />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Link href="/profile" className="text-sm font-medium text-brand hover:underline">
          ‹ Profile
        </Link>
        <span className="text-sm text-slate-500">
          {i + 1} of {cards.length}
        </span>
        <button type="button" className="btn-primary" onClick={share}>
          Share This Card
        </button>
      </div>
      {note && (
        <p className="mt-3 text-center text-sm text-emerald-700" role="status">
          {note}
        </p>
      )}
    </div>
  );
}
