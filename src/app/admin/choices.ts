import type { Choice } from "./rule-choices";
import { GAME_TIME_CHOICES, rules } from "@/lib/rules";
import { formatTime } from "@/lib/time";

// Shared by the Admin settings sections (split from page.tsx, security review 2026-11-18).

export const MILES_LABEL: Record<number, string> = { 0.25: "¼", 0.5: "½" };

// Dropdown choices for the round 3 rules (Jake, 2026-11-01).
export const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
export const opts = (list: readonly number[], label: (n: number) => string): Choice[] => list.map((n) => ({ value: String(n), label: label(n) }));
export const APPROVAL: Choice[] = [
  { value: "admin", label: "An Administrator Approves" },
  { value: "auto", label: "Automatic, No Approval" },
];
export const MONTHS: Choice[] = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: new Date(2000, i, 1).toLocaleString("en-US", { month: "long" }),
}));
export const WEEKDAY_CHOICES: Choice[] = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((d, i) => ({
  value: String(i),
  label: d,
}));
export const HOURS: Choice[] = Array.from({ length: 24 }, (_, h) => ({
  value: String(h),
  label: formatTime(`2000-01-01 ${String(h).padStart(2, "0")}:00:00`),
}));
export const GAME_TIMES: Choice[] = GAME_TIME_CHOICES.map((m) => ({
  value: String(m),
  label: formatTime(`2000-01-01 ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}:00`),
}));
export const field = (name: keyof ReturnType<typeof rules>, label: string, choices: Choice[]) => ({
  name,
  label,
  value: String(rules()[name]),
  choices,
});
