// Roles a department adds (Admin settings › Scheduling › Roles, Jake 2026-10-21).
// A role built on Scheduler can also do some administrator jobs; one built on
// Employee is a new name for an employee. Client-safe: the Roles card shows these.

export const POWERS = [
  { id: "publish", label: "Publish Schedules", detail: "Publish the shifts they schedule, not just trainings." },
  { id: "timeClock", label: "Time Clock", detail: "Clock people in and out, fix clock times and approve time sheets." },
  { id: "leave", label: "Approve Leave", detail: "Approve or deny leave requests." },
  { id: "requests", label: "Approve Shift Requests", detail: "Approve released shifts, open shift pick-ups and shift swaps." },
  { id: "payroll", label: "Payroll and Reports", detail: "See Payroll and Reports, download them, and set pay rates." },
] as const;

export type Power = (typeof POWERS)[number]["id"];
export const isPower = (v: string): v is Power => POWERS.some((p) => p.id === v);

export type CustomRole = { id: number; name: string; base: "employee" | "scheduler"; powers: Power[] };

/** "Publish Schedules · Time Clock", or "No administrator jobs". */
export const powersLabel = (powers: readonly string[]) =>
  POWERS.filter((p) => powers.includes(p.id))
    .map((p) => p.label)
    .join(" · ") || "No administrator jobs";
