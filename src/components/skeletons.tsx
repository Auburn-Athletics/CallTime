/**
 * Gray placeholders in the shape of the page that's on its way (2026-10-27), so the layout
 * doesn't jump when the real content arrives. Each tab's loading.tsx puts these together.
 */

const bar = "rounded bg-slate-200";

export function SkeletonPage({
  children,
  tabs = 0,
}: {
  children: React.ReactNode;
  tabs?: number;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-pulse pt-1 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading…</span>
      <div className={`mb-2 h-7 w-48 ${bar}`} />
      <div className={`mb-6 h-4 w-72 max-w-full ${bar}`} />
      {tabs > 0 && (
        <div className="mb-6 inline-flex gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
          {Array.from({ length: tabs }, (_, i) => (
            <div key={i} className="h-8 w-20 rounded-md bg-slate-100" />
          ))}
        </div>
      )}
      {children}
    </div>
  );
}

/** A card with a heading row and table rows. */
export function SkeletonTable({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 p-4">
        <div className={`h-4 w-40 ${bar}`} />
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3">
            <div className="h-8 w-8 shrink-0 rounded-full bg-slate-200" />
            <div
              className={`h-4 ${bar}`}
              style={{ width: `${30 + ((i * 17) % 35)}%` }}
            />
            <div className={`ml-auto h-4 w-16 ${bar}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A row of cards, like the Dashboard's panels or the Schedule's games. */
export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card space-y-3 p-4">
          <div className={`h-4 w-1/2 ${bar}`} />
          <div className={`h-3 w-3/4 ${bar}`} />
          <div className="h-1.5 rounded-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
