"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { timerText, useTimer } from "./use-timer";

const seconds = (local: string) => Date.parse(`${local.replace(" ", "T")}Z`) / 1000;

/**
 * Counts down from the server's `now` to `to` (both local "YYYY-MM-DD HH:MM:SS" times), then refreshes
 * the page so the card moves on to its next phase. More than a day out it shows days and hours.
 */
export function Countdown({ now, to, className = "" }: { now: string; to: string; className?: string }) {
  const router = useRouter();
  const total = Math.max(0, Math.round(seconds(to) - seconds(now)));
  // Ticks as the person chose in Profile › Accessibility Settings (Live, Calm, Paused or Hidden); the page still moves on at zero.
  const t = useTimer(total, -1);
  useEffect(() => {
    if (total <= 0) return;
    const id = setTimeout(() => router.refresh(), Math.max(0, t.read()) * 1000 + 500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, router]);
  if (t.hidden) return <span className={className}>Timer hidden</span>;
  return (
    <span className={`tabular-nums ${className}`} role="timer" aria-live="off">
      {timerText(t.seconds, t.calm, "countdown")}
    </span>
  );
}
