"use client";

import { usePathname } from "next/navigation";
import { SegmentTabs } from "@/components/ui";

const TABS = [
  { href: "/time-clock", label: "Overview" },
  { href: "/time-clock/add", label: "Add Clock Time" },
  { href: "/time-clock/manage", label: "Manage Time Sheets" },
];

export function TimeClockTabs() {
  const pathname = usePathname();
  return <SegmentTabs label="Time clock" items={TABS.map((t) => ({ ...t, on: pathname === t.href }))} />;
}
