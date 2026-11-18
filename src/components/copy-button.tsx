"use client";

import { useEffect, useRef, useState } from "react";

/** Puts `text` on the clipboard, with a fallback for browsers or pages where the Clipboard API isn't allowed. */
async function copyText(text: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the older way below.
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "0";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  area.setSelectionRange(0, text.length); // iPhone needs the range set.
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/** A button that copies `text` and says "Copied" for a moment (Jake, 2026-11-18: the new-hire sign-up link). */
export function CopyButton({ text, label = "Copy Link", className = "btn-primary" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function onClick() {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 2000);
  }

  return (
    <button type="button" onClick={onClick} className={className} aria-live="polite">
      {state === "copied" ? "✓ Copied" : state === "failed" ? "Press and hold the link to copy" : label}
    </button>
  );
}
