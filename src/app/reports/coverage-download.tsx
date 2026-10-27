"use client";

import { useEffect, useState } from "react";

const FORM = "coverage-download";
const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=id][form=${FORM}]`)];

/**
 * Event Coverage's Excel download (Jake, 2026-10-19): check the events to
 * include (or use the heading's box for all of them), then Download Selected.
 * Download All takes every event in the list.
 */
export function CoverageDownload({ allIds }: { allIds: number[] }) {
  const [checked, setChecked] = useState(0);
  useEffect(() => {
    const count = () => setChecked(boxes().filter((b) => b.checked).length);
    document.addEventListener("change", count);
    count();
    return () => document.removeEventListener("change", count);
  }, []);
  return (
    <form id={FORM} action="/reports/coverage.xlsx" method="get" className="flex flex-wrap items-center gap-2">
      <button className="btn-primary" disabled={!checked}>
        {checked ? `Download ${checked} Selected (Excel)` : "Check events to download"}
      </button>
      <a href={`/reports/coverage.xlsx?${allIds.map((id) => `id=${id}`).join("&")}`} className="btn-secondary">
        Download All (Excel)
      </a>
    </form>
  );
}

/** The heading's checkbox: checks or clears every event in the list. */
export function CheckAllEvents() {
  const [all, setAll] = useState(false);
  useEffect(() => {
    const sync = () => {
      const b = boxes();
      setAll(b.length > 0 && b.every((x) => x.checked));
    };
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, []);
  return (
    <input
      type="checkbox"
      aria-label="Check every event"
      checked={all}
      className="h-4 w-4 accent-brand"
      onChange={(e) => {
        for (const b of boxes()) b.checked = e.target.checked;
        setAll(e.target.checked);
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}
