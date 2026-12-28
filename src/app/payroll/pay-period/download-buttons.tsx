"use client";

import { useRef, useState } from "react";

export type DownloadWarning = { label: string; count: number };

/**
 * Pay Period's downloads (walkthrough, 2026-11-13, warning rewritten Dec 21): they sit under Fix Before Payroll. While
 * anything is left to fix, tapping one opens a warning that lists what is open and lets the admin go fix it or download
 * anyway (Jake, Dec 21: warn, don't block). It was a browser pop-up with only a total; this one names the items.
 */
export function DownloadButtons({ qs, warnings }: { qs: string; warnings: DownloadWarning[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [href, setHref] = useState("");
  const total = warnings.reduce((n, w) => n + w.count, 0);
  const ask = (url: string) => (e: React.MouseEvent) => {
    if (!total) return;
    e.preventDefault();
    setHref(url);
    dialog.current?.showModal();
  };
  const xlsx = `/payroll/pay-period/download.xlsx?${qs}`;
  const csv = `/payroll/pay-period/download.csv?${qs}`;
  return (
    <>
      <div className="flex w-full flex-wrap gap-2 *:w-full sm:w-auto sm:*:w-auto">
        <a href={xlsx} onClick={ask(xlsx)} className="btn-primary">
          Download as Excel
        </a>
        <a href={csv} onClick={ask(csv)} className="btn-secondary">
          Download CSV
        </a>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="download-warning"
        className="w-[min(32rem,calc(100vw-2rem))] m-auto rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-black/50"
      >
        <div className="p-4 sm:p-6">
          <h2 id="download-warning" className="text-lg font-semibold">
            Not Ready for Payroll
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {total === 1 ? "1 thing" : `${total} things`} in this pay period could make the hours in the file wrong:
          </p>
          <ul className="my-3 space-y-1 text-sm">
            {warnings.map((w) => (
              <li key={w.label} className="flex gap-2">
                <span className="w-8 shrink-0 text-right font-semibold time">{w.count}</span>
                <span>{w.label}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-slate-600">You can still download it. Fixing these first means no corrected file later.</p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-primary" onClick={() => dialog.current?.close()}>
              Go Fix Them
            </button>
            <a href={href} onClick={() => dialog.current?.close()} className="btn-secondary">
              Download Anyway
            </a>
          </div>
        </div>
      </dialog>
    </>
  );
}
