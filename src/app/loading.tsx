/**
 * Shown the moment someone opens a page, until it's ready (2026-10-25), so a slow
 * connection at the stadium doesn't look like a tap that did nothing.
 */
export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="animate-pulse pt-6">
      <span className="sr-only">Loading…</span>
      <div className="mb-2 h-7 w-48 rounded-lg bg-slate-200" />
      <div className="mb-6 h-4 w-72 max-w-full rounded bg-slate-200" />
      <div className="card space-y-3 p-5">
        <div className="h-4 w-3/4 rounded bg-slate-200" />
        <div className="h-4 w-1/2 rounded bg-slate-200" />
        <div className="h-4 w-2/3 rounded bg-slate-200" />
        <div className="h-4 w-1/3 rounded bg-slate-200" />
      </div>
    </div>
  );
}
