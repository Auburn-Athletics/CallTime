"use client";

import { usePathname } from "next/navigation";
import { SegmentTabs } from "@/components/ui";

const TABS = [
  { href: "/staff", label: "Employees" },
  { href: "/staff/show-types", label: "Show Types" },
  { href: "/staff/positions", label: "Positions" },
  { href: "/staff/employee-types", label: "Employee Types" },
  { href: "/staff/certifications", label: "Certifications" },
];

export function StaffTabs() {
  const pathname = usePathname();
  return <SegmentTabs label="Staff sections" items={TABS.map((t) => ({ ...t, on: pathname === t.href }))} />;
}
