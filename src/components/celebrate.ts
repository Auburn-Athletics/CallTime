// Big moments get a quick flourish (Jake, 2026-11-02): an ON AIR stamp after publishing and a green check
// after approving. Skipped for anyone with Reduce Motion on (globals.css hides .celebrate too).

export function celebrate(kind: "onair" | "check") {
  if (
    typeof window === "undefined" ||
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.motion === "reduce"
  )
    return;
  const layer = document.createElement("div");
  layer.className = "celebrate";
  layer.setAttribute("aria-hidden", "true");
  if (kind === "onair") {
    layer.innerHTML = '<span class="celebrate-stamp">On Air</span>';
  } else {
    layer.innerHTML =
      '<span class="celebrate-check"><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), kind === "onair" ? 1900 : 1300);
}
