"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A sideways-scrolling box (a wide table) that shows a soft shadow on the edge where more is hidden, and
 * drops it once that edge is reached. Without a cue the Pay Period table hid its Adjusted Unit column and the
 * Staff list its Notes column with nothing to say they scrolled (walkthrough, Dec 14).
 */
export function ScrollCue({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = Math.ceil(el.scrollLeft + el.clientWidth) < el.scrollWidth - 4;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const watch = new ResizeObserver(update);
    watch.observe(el);
    if (el.firstElementChild) watch.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      watch.disconnect();
    };
  }, []);

  return (
    <div className={`scroll-cue relative ${className}`} data-more-left={more.left || undefined} data-more-right={more.right || undefined}>
      <div ref={box} className="overflow-x-auto">
        {children}
      </div>
    </div>
  );
}
