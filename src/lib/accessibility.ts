// Accessibility Settings (Dec 7 list, Jake): each employee's own Text Size, High Contrast, Dark Mode, Reduced Motion and
// Timers choices, saved on their profile so they follow them to every phone and computer. The layout turns them into
// attributes on <html> (data-text-size, data-contrast, data-motion, data-timers), which globals.css and the timers read.
import type { Theme } from "@/lib/theme";

export const TEXT_SIZES = [
  { id: "normal", label: "Standard" },
  { id: "large", label: "Large" },
  { id: "larger", label: "Extra Large" },
] as const;
export type TextSize = (typeof TEXT_SIZES)[number]["id"];

/** Live: ticks every second. Calm: changes once a minute, without the seconds. Paused: starts still (Resume on each timer). Hidden: no timer. */
export const TIMER_MODES = [
  { id: "live", label: "Live", hint: "Ticks every second" },
  { id: "calm", label: "Calm", hint: "Updates once a minute, no seconds" },
  { id: "paused", label: "Paused", hint: "Stays still until you tap Resume" },
  { id: "off", label: "Hidden", hint: "No ticking timer; times stay as written" },
] as const;
export type TimerMode = (typeof TIMER_MODES)[number]["id"];

export type AccessPrefs = {
  textSize: TextSize;
  highContrast: boolean;
  /** Match My Device, Light or Dark. */
  theme: Theme;
  reducedMotion: boolean;
  timers: TimerMode;
};

export const DEFAULT_ACCESS: AccessPrefs = { textSize: "normal", highContrast: false, theme: "system", reducedMotion: false, timers: "live" };

/** What's stored on the person (JSON text), or the defaults for anything missing or not recognised. */
export function parseAccess(raw: string | null | undefined): AccessPrefs {
  let v: Record<string, unknown> = {};
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === "object") v = parsed as Record<string, unknown>;
  } catch {}
  const pick = <T extends string>(value: unknown, allowed: readonly { id: T }[], fallback: T): T =>
    allowed.some((a) => a.id === value) ? (value as T) : fallback;
  return {
    textSize: pick(v.textSize, TEXT_SIZES, DEFAULT_ACCESS.textSize),
    highContrast: v.highContrast === true,
    theme: v.theme === "light" || v.theme === "dark" || v.theme === "system" ? v.theme : DEFAULT_ACCESS.theme,
    reducedMotion: v.reducedMotion === true,
    timers: pick(v.timers, TIMER_MODES, DEFAULT_ACCESS.timers),
  };
}

/** Whether they've ever saved choices (so their account's Dark Mode wins over what this device remembers). */
export const hasSavedAccess = (raw: string | null | undefined) => !!raw;

/** The attributes the layout puts on <html>. */
export function accessAttrs(p: AccessPrefs) {
  return {
    "data-text-size": p.textSize === "normal" ? undefined : p.textSize,
    "data-contrast": p.highContrast ? "more" : undefined,
    "data-motion": p.reducedMotion ? "reduce" : undefined,
    "data-timers": p.timers,
  };
}

/** The name of the event the page listens for to apply a change at once, before the page is drawn again. */
export const ACCESS_EVENT = "calltime-access";
