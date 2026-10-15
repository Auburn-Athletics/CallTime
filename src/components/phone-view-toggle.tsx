"use client";

import { useEffect, useState } from "react";

/**
 * Demo site only (Jake, 2026-10-15): shows the app inside a phone frame on a
 * computer, to show prospects how it works on a phone. Inside the frame the
 * same spot offers the way back to the full-size view.
 */
export function PhoneViewToggle() {
  const [inFrame, setInFrame] = useState<boolean | null>(null);
  useEffect(() => setInFrame(window.self !== window.top), []);
  if (inFrame === null) return null;
  const here = () => window.location.pathname + window.location.search;
  if (inFrame)
    return (
      <button
        type="button"
        onClick={() => {
          window.top!.location.href = here();
        }}
        className="underline underline-offset-2"
      >
        Leave phone view
      </button>
    );
  return (
    <a
      href="/phone-view"
      onClick={(e) => {
        e.preventDefault();
        window.location.href = `/phone-view?path=${encodeURIComponent(here())}`;
      }}
      className="hidden underline underline-offset-2 md:inline"
    >
      Phone view
    </a>
  );
}
