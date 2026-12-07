// Dark mode (Jake, 2026-10-21): each device remembers Match My Device, Light or Dark.

export type Theme = "system" | "light" | "dark";
export const THEME_KEY = "calltime-theme";
/** Sent to the page (layout.tsx) when the choice changes, so it switches at once. */
export const THEME_EVENT = "calltime-theme";

/**
 * Runs in the page's head before anything is drawn, and again when the device or the choice changes. A signed-in person's
 * saved Dark Mode choice (Accessibility Settings) is copied into this device's storage first, so it follows them to any phone.
 */
export const themeScript = (account: Theme | null) =>
  `(function(){try{var a=${JSON.stringify(account)};if(a){if(a==="system")localStorage.removeItem(${JSON.stringify(THEME_KEY)});else localStorage.setItem(${JSON.stringify(THEME_KEY)},a)}}catch(e){}})();` +
  THEME_SCRIPT;

const THEME_SCRIPT = `(function(){var m=matchMedia("(prefers-color-scheme: dark)");function a(){var p="system";try{p=localStorage.getItem(${JSON.stringify(THEME_KEY)})||"system"}catch(e){}document.documentElement.dataset.theme=p==="dark"||(p==="system"&&m.matches)?"dark":"light"}a();m.addEventListener("change",a);addEventListener(${JSON.stringify(THEME_EVENT)},a)})()`;
