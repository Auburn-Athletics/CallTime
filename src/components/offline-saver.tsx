"use client";

import { useEffect } from "react";

/** Where the offline call sheet lives on the device (read by public/offline.html). */
export const CALL_SHEET_KEY = "calltime-callsheet";
const EVERY_MINUTES = 10;

/**
 * Keeps a copy of the person's next two weeks of shifts on this device and turns on the service
 * worker that shows it when there's no connection (Jake, 2026-10-21: stadium cell service dies).
 */
export function OfflineSaver({ token }: { token?: string }) {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    let saved: { at?: number; token?: string } = {};
    try {
      saved = JSON.parse(localStorage.getItem(CALL_SHEET_KEY) ?? "{}");
    } catch {}
    if (saved.at && Date.now() - saved.at < EVERY_MINUTES * 60_000 && (saved.token ?? "") === (token ?? "")) return;
    // The link's token goes in a header, not the address, so it stays out of server logs (security review, 2026-11-18).
    fetch("/api/call-sheet", { cache: "no-store", headers: token ? { "x-schedule-token": token } : {} })
      .then((r) => (r.ok ? r.json() : null))
      .then((sheet) => {
        if (sheet) localStorage.setItem(CALL_SHEET_KEY, JSON.stringify({ ...sheet, at: Date.now(), token: token ?? "" }));
      })
      .catch(() => {});
  }, [token]);
  return null;
}

/** After signing out, the saved call sheet comes off the device. */
export function ForgetCallSheet() {
  useEffect(() => {
    try {
      localStorage.removeItem(CALL_SHEET_KEY);
    } catch {}
  }, []);
  return null;
}
