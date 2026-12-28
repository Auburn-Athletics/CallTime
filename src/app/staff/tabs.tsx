"use client";

import { usePathname } from "next/navigation";
import { SegmentTabs } from "@/components/ui";

const TABS = [
  { href: "/staff", label: "Employees" },
  { href: "/staff/crew-attendance", label: "Crew Attendance" },
  { href: "/staff/bench-depth", label: "Bench Depth" },
  { href: "/staff/show-types", label: "Show Types" },
  { href: "/staff/positions", label: "Positions" },
  { href: "/staff/employee-types", label: "Employee Types" },
  { href: "/staff/certifications", label: "Certifications" },
  { href: "/staff/achievements", label: "Achievements" },
];

export function StaffTabs() {
  const pathname = usePathname();
  return <SegmentTabs label="Staff sections" items={TABS.map((t) => ({ ...t, on: pathname === t.href }))} />;
}
