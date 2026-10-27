import { SkeletonCards, SkeletonPage } from "@/components/skeletons";

/**
 * Shown the moment someone opens a page, until it's ready (2026-10-25), so a slow
 * connection at the stadium doesn't look like a tap that did nothing. Shaped like the
 * Dashboard (2026-10-27); tabs with their own loading.tsx show their own shape.
 */
export default function Loading() {
  return (
    <SkeletonPage>
      <div className="card mb-8 h-36" />
      <SkeletonCards count={4} />
    </SkeletonPage>
  );
}
