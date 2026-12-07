"use client";

import { useEffect, useRef, useState } from "react";

// Numbers that count up from zero the first time they show (Jake, 2026-11-03). The real number is in the
// page from the start, so screen readers, printing and anyone with Reduce Motion on just see it.

export function CountUp({ value, decimals = 0, prefix = "", suffix = "" }: { value: number; decimals?: number; prefix?: string; suffix?: string }) {
  const [shown, setShown] = useState(value);
  const ran = useRef(false);
  useEffect(() => {
    if (
      ran.current ||
      !value ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "reduce"
    )
      return;
    ran.current = true;
    const start = performance.now();
    const ms = 700;
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  const text = shown.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return (
    <span className="tabular-nums">
      <span aria-hidden>
        {prefix}
        {text}
        {suffix}
      </span>
      <span className="sr-only">
        {prefix}
        {value.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
        {suffix}
      </span>
    </span>
  );
}

/** A figure as text ("$1,234.50", "42", "7.5 hrs") that counts up when it starts with a number; anything else shows as is. */
export function CountUpText({ text }: { text: string | number }) {
  const m = /^(\$?)(\d[\d,]*)(\.\d+)?(.*)$/.exec(String(text));
  if (!m) return <>{text}</>;
  const value = Number(`${m[2].replace(/,/g, "")}${m[3] ?? ""}`);
  return <CountUp value={value} decimals={m[3] ? m[3].length - 1 : 0} prefix={m[1]} suffix={m[4]} />;
}
