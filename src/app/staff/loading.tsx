import { SkeletonPage, SkeletonTable } from "@/components/skeletons";

/** This tab's shape while it loads (2026-10-27): section switcher, then a table. */
export default function Loading() {
  return (
    <SkeletonPage tabs={3}>
      <SkeletonTable />
    </SkeletonPage>
  );
}
