"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ACCESS_EVENT, type TimerMode } from "@/lib/accessibility";
import { clockText, countdownText, hoursMinutesText } from "@/lib/duration";

/**
 * The person's own choice for ticking timers (Profile › Accessibility Settings, Dec 7 list, Jake), from the
 * data-timers attribute on <html>. Reduced Motion, or the device's own setting, turns Live into Calm.
 */
export function useTimerMode(): TimerMode {
  const [mode, setMode] = useState<TimerMode>("live");
  useEffect(() => {
    const read = () => {
      const el = document.documentElement;
      const chosen = (el.dataset.timers as TimerMode | undefined) ?? "live";
      const reduced = el.dataset.motion === "reduce" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      setMode(chosen === "live" && reduced ? "calm" : chosen);
    };
    read();
    window.addEventListener(ACCESS_EVENT, read);
    return () => window.removeEventListener(ACCESS_EVENT, read);
  }, []);
  return mode;
}

/**
 * A timer that counts up (dir 1) or down (-1) from `base` seconds, as the person chose: Live ticks each second, Calm
 * moves once a minute without seconds, Paused starts still, Hidden shows no number. Each timer can also be paused or
 * shown on the spot (WCAG 2.2.2). `frozen` holds it still for good, like time worked on a break. The real time keeps
 * running underneath: `read()` gives it, and resuming jumps to it.
 */
export function useTimer(base: number, dir: 1 | -1 = 1, frozen = false) {
  const mode = useTimerMode();
  const start = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const calm = mode === "calm";
  // Follow a changed choice, but only the person's tap on a timer overrides it after that.
  useEffect(() => {
    setPaused(mode === "paused");
    setHidden(mode === "off");
  }, [mode]);
  const read = useCallback(() => base + dir * Math.floor((Date.now() - start.current) / 1000), [base, dir]);
  useEffect(() => {
    start.current = Date.now();
    setElapsed(0);
  }, [base]);
  useEffect(() => {
    if (frozen || paused || hidden) return;
    const tick = () => setElapsed(Math.floor((Date.now() - start.current) / 1000));
    tick();
    const id = setInterval(tick, calm ? 60_000 : 1000);
    return () => clearInterval(id);
  }, [frozen, paused, hidden, calm]);
  const seconds = Math.max(0, base + dir * elapsed);
  return {
    seconds,
    calm,
    paused: paused || frozen,
    hidden,
    read: () => Math.max(0, read()),
    togglePause: () => setPaused((p) => !p),
    toggleHidden: () => setHidden((h) => !h),
  };
}

/** A timer's text: H:MM, the same as worked totals on the Time Clock. */
export const timerText = (seconds: number, calm: boolean, kind: "clock" | "countdown" = "clock") =>
  calm ? hoursMinutesText(Math.floor(seconds / 60)) : kind === "clock" ? clockText(seconds) : countdownText(seconds);

/** The small Pause / Resume and Hide / Show buttons under a timer. */
export function TimerControls({ t, className = "" }: { t: ReturnType<typeof useTimer>; className?: string }) {
  return (
    <span className={`inline-flex gap-3 text-xs ${className}`}>
      {!t.hidden && (
        <button type="button" className="min-h-6 font-semibold underline" onClick={t.togglePause} aria-pressed={t.paused}>
          {t.paused ? "Resume Timer" : "Pause Timer"}
        </button>
      )}
      <button type="button" className="min-h-6 font-semibold underline" onClick={t.toggleHidden} aria-pressed={t.hidden}>
        {t.hidden ? "Show Timer" : "Hide Timer"}
      </button>
    </span>
  );
}
