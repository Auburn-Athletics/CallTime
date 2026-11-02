"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");
const seconds = (local: string) => Date.parse(`${local.replace(" ", "T")}Z`) / 1000;

/**
 * Counts down from the server's `now` to `to` (both local "YYYY-MM-DD HH:MM:SS" times), then refreshes
 * the page so the card moves on to its next phase. More than a day out it shows days and hours.
 */
export function Countdown({ now, to, className = "" }: { now: string; to: string; className?: string }) {
  const router = useRouter();
  const total = Math.max(0, Math.round(seconds(to) - seconds(now)));
  const [start] = useState(() => Date.now());
  const [gone, setGone] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setGone(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(id);
  }, [start]);
  const left = Math.max(0, total - gone);
  useEffect(() => {
    if (total > 0 && left === 0) router.refresh();
  }, [left, total, router]);
  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);
  const text = d > 0 ? `${d}d ${h}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(left % 60)}`;
  return (
    <span className={`tabular-nums ${className}`} role="timer" aria-live="off">
      {text}
    </span>
  );
}
