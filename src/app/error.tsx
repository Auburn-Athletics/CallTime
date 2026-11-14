"use client";

import { useEffect } from "react";
import { reportError } from "@/lib/report-error";

/**
 * Shown instead of a blank error page when something on a page fails. Right
 * after the app is updated, a page left open can be out of date, so refreshing
 * is the first thing to try.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    reportError(error);
  }, [error]);
  return (
    <div className="card mx-auto mt-10 max-w-md p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-600">
        If this page was open while the app was updated, refreshing usually fixes it. It&apos;s been reported. If it keeps happening, use Leave
        Feedback to say what you were doing.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Refresh the Page
        </button>
        <button type="button" className="btn-secondary" onClick={reset}>
          Try Again
        </button>
      </div>
      {error.digest && <p className="mt-4 text-xs text-slate-500">Error code {error.digest}</p>}
    </div>
  );
}
