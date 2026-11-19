"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { reportLocation, setLocationConsent } from "@/app/actions";
import { XIcon } from "@/components/ui";

/**
 * Auto Clock-Out (Jake, 2026-10-16): while the person is on the clock and
 * CallTime is open, sends where the phone is at most once a minute, and every
 * 2 minutes even when it isn't moving. The server decides whether they're too
 * far from the office and venues and clocks them out. Phones only share
 * location with an open web page, so a closed app can't be checked. It stays
 * on the page when they're off the clock (`active` false) so the notice that
 * they were clocked out survives the refresh.
 *
 * Nothing is sent until the person agrees (security review, 2026-11-18): the first time they're on the
 * clock they're told what's sent and kept, and asked. "Not now" asks again the next time they clock in.
 */
export function LocationWatcher({ token, active, consented }: { token?: string; active: boolean; consented: boolean }) {
  const router = useRouter();
  const [message, setMessage] = useState<string>();
  const [agreed, setAgreed] = useState(consented);
  const [asking, setAsking] = useState(false);
  useEffect(() => setAgreed(consented), [consented]);
  useEffect(() => {
    if (!active || agreed || !("geolocation" in navigator)) return setAsking(false);
    let declined = false;
    try {
      declined = sessionStorage.getItem("locationNotNow") === "1";
    } catch {}
    setAsking(!declined);
  }, [active, agreed]);
  useEffect(() => {
    if (!active || !agreed || !("geolocation" in navigator)) return;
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
  }, [token, router, active, agreed]);
  if (asking)
    return (
      <div
        role="dialog"
        aria-labelledby="location-consent-title"
        className="fixed inset-x-0 bottom-24 z-50 mx-auto w-[calc(100vw-2rem)] max-w-md rounded-xl bg-white p-4 text-sm text-slate-700 shadow-lg ring-1 ring-slate-200 md:bottom-6"
      >
        <p id="location-consent-title" className="font-semibold text-slate-900">
          Use your location for automatic clock-out?
        </p>
        <p className="mt-1">
          While you&apos;re on the clock and CallTime is open, your phone sends its location about once a minute. CallTime only works out how
          far you are from the office and venues; your location itself isn&apos;t kept. If you&apos;re too far away, you&apos;re clocked
          out and the distance goes on your time sheet.
        </p>
        <p className="mt-1 text-slate-500">You can turn this off any time on your Profile.</p>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              try {
                sessionStorage.setItem("locationNotNow", "1");
              } catch {}
              setAsking(false);
            }}
          >
            Not Now
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setAsking(false);
              setAgreed(true);
              setLocationConsent(true, token).catch(() => setAgreed(false));
            }}
          >
            Allow
          </button>
        </div>
      </div>
    );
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
