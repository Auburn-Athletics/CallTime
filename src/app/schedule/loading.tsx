import { SkeletonCards, SkeletonPage } from "@/components/skeletons";

/** The Schedule's shape while it loads (2026-10-27): view switcher, then games. */
export default function Loading() {
  return (
    <SkeletonPage tabs={3}>
      <SkeletonCards count={6} />
    </SkeletonPage>
  );
}
