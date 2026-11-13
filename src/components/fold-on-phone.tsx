"use client";

import { useEffect } from "react";

/**
 * On a phone, closes the Dashboard panels marked data-fold once the page opens, so only the first panel starts
 * open (Jake, 2026-11-13). Wider screens keep them all open. Each panel's title still opens or closes it.
 */
export function FoldOnPhone() {
  useEffect(() => {
    if (!matchMedia("(max-width: 639px)").matches) return;
    document.querySelectorAll<HTMLDetailsElement>("details[data-fold]").forEach((d) => (d.open = false));
  }, []);
  return null;
}
