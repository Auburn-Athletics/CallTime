// Tab names a department can change in Admin settings › Customization (Jake, 2026-11-01).
// Keys are the tab's address; "/my" is an employee's My schedule tab.

export const TABS = [
  { key: "/", label: "Dashboard" },
  { key: "/schedule", label: "Schedule" },
  { key: "/my", label: "My Schedule" },
  { key: "/time-clock", label: "Time Clock" },
  { key: "/leave", label: "Leave" },
  { key: "/availability", label: "Availability" },
  { key: "/staff", label: "Staff" },
  { key: "/payroll", label: "Payroll" },
  { key: "/reports", label: "Reports" },
] as const;

export type TabKey = (typeof TABS)[number]["key"];
export type TabNames = Partial<Record<TabKey, string>>;
export const MAX_TAB_NAME = 20;

/** Only known tabs, with names trimmed to MAX_TAB_NAME characters. */
export function cleanTabNames(raw: unknown): TabNames {
  if (!raw || typeof raw !== "object") return {};
  const out: TabNames = {};
  for (const t of TABS) {
    const v = (raw as Record<string, unknown>)[t.key];
    if (typeof v === "string" && v.trim()) out[t.key] = v.trim().slice(0, MAX_TAB_NAME);
  }
  return out;
}
