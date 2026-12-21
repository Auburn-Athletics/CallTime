"use client";

import { usePathname } from "next/navigation";
import { SegmentTabs } from "@/components/ui";

const TABS = [
  { href: "/time-clock", label: "Overview" },
  // A live screen for the control room (Jake, 2026-11-13).
  { href: "/time-clock/board", label: "Game Day Board" },
  { href: "/time-clock/add", label: "Add Clock Time" },
  { href: "/time-clock/manage", label: "Manage Time Sheets" },
  // Employees who forgot to clock out ask for the time they left (walkthrough build, Dec 21).
  { href: "/time-clock/requests", label: "Clock-Out Requests" },
];

export function TimeClockTabs() {
  const pathname = usePathname();
  return <SegmentTabs label="Time clock" items={TABS.map((t) => ({ ...t, on: pathname === t.href }))} />;
}
