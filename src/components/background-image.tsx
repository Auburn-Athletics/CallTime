"use client";

import { useEffect } from "react";
import type { Background } from "@/lib/settings";

/**
 * The picture or logo from Admin settings › Customization, behind everything on
 * signed-in pages. Faded to 12% unless fading is turned off, so it never fights the page.
 *
 * At full strength, text sitting right on it has to read (Jake, 2026-10-16): once
 * the picture loads, its average brightness picks light or dark text
 * (html[data-bg-tone], see globals.css), remembered on this device so the next
 * page starts right. A centered picture leaves the light page around it, so it
 * keeps dark text with a light glow.
 */
export function BackgroundImage({ url, faded, fit }: Background) {
  useEffect(() => {
    if (faded || fit !== "fill") delete document.documentElement.dataset.bgTone;
  }, [faded, fit]);
  const measure = (img: HTMLImageElement) => {
    if (faded || fit !== "fill") return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 32;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#f8fafc"; // the page color, under any see-through parts
      ctx.fillRect(0, 0, 32, 32);
      ctx.drawImage(img, 0, 0, 32, 32);
      const px = ctx.getImageData(0, 0, 32, 32).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      const tone = sum / (px.length / 4) / 255 < 0.55 ? "dark" : "light";
      document.documentElement.dataset.bgTone = tone;
      localStorage.setItem(`bgTone:${url}`, tone);
    } catch {}
  };
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center print:hidden"
      style={{ opacity: faded ? 0.12 : 1 }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        ref={(img) => {
          if (img?.complete && img.naturalWidth) measure(img);
        }}
        onLoad={(e) => measure(e.currentTarget)}
        className={fit === "fill" ? "h-full w-full object-cover" : "max-h-[60vh] w-[min(70vw,36rem)] object-contain md:ml-56"}
      />
    </div>
  );
}
