"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dateLocale, hourOpts } from "@/lib/time";

/**
 * Re-renders the page from the server every few seconds while it is open, so
 * new clock-ins show up without anyone reloading.
 */
export function LiveRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  const [at, setAt] = useState<string>("");
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
      setAt(new Date().toLocaleTimeString(dateLocale(), { ...hourOpts(), hour: "numeric", minute: "2-digit", second: "2-digit" }));
    };
    tick();
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, seconds]);
  return (
    <span className="inline-flex items-center gap-2 text-xs text-slate-500" aria-live="off">
      <span className="relative flex h-2.5 w-2.5">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
      </span>
      Live{at && ` · updated ${at}`}
    </span>
  );
}
