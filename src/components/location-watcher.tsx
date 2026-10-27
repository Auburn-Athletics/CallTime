"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { reportLocation } from "@/app/actions";
import { XIcon } from "@/components/ui";

/**
 * Auto Clock-Out (Jake, 2026-10-16): while the person is on the clock and
 * CallTime is open, sends where the phone is at most once a minute, and every
 * 2 minutes even when it isn't moving. The server decides whether they're too
 * far from the office and venues and clocks them out. Phones only share
 * location with an open web page, so a closed app can't be checked. It stays
 * on the page when they're off the clock (`active` false) so the notice that
 * they were clocked out survives the refresh.
 */
export function LocationWatcher({ token, active }: { token?: string; active: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  useEffect(() => {
    if (!active || !("geolocation" in navigator)) return;
    let last = 0;
    let done = false;
    const send = (pos: GeolocationPosition) => {
      if (done || Date.now() - last < 60_000) return;
      last = Date.now();
      reportLocation(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, token)
        .then((r) => {
          if (!r?.clockedOut) return;
          done = true;
          setMessage(r.clockedOut);
          router.refresh();
        })
        .catch(() => {});
    };
    const options = { maximumAge: 60_000, timeout: 30_000 };
    const watch = navigator.geolocation.watchPosition(send, () => {}, options);
    const timer = setInterval(() => navigator.geolocation.getCurrentPosition(send, () => {}, options), 120_000);
    return () => {
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [token, router, active]);
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-24 z-50 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-start gap-3 rounded-xl bg-slate-900 px-4 py-3 text-sm text-white shadow-lg md:bottom-6"
    >
      <span>{message}</span>
      <button type="button" className="font-semibold text-white/80 hover:text-white" onClick={() => setMessage(undefined)} aria-label="Close">
        <XIcon />
      </button>
    </div>
  );
}
