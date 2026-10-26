// What unlocks an achievement, in words (Jake, 2026-10-26). Client-safe: the Staff › Achievements
// form and the server both use it.
import type { AchievementRule } from "@/db/schema";

export const RULES: { id: AchievementRule; label: string; hint: string }[] = [
  { id: "manual", label: "Given by an administrator", hint: "Only given by hand, from a person's profile or here." },
  { id: "shifts", label: "Shifts worked", hint: "Unlocks when someone has worked this many shifts, optionally of one show type or position." },
  {
    id: "availability",
    label: "Availability in on time",
    hint: "Unlocks when someone turns in availability by the due date this many months in a row.",
  },
  {
    id: "first_position",
    label: "First shift at a new position",
    hint: "Unlocks each time someone works their first shift at a position, optionally on one show type.",
  },
];

export const PERIODS = [
  { id: "school_year", label: "This school year (August to July)" },
  { id: "calendar_year", label: "This calendar year" },
  { id: "all_time", label: "All time" },
] as const;
export type Period = (typeof PERIODS)[number]["id"];

export const BADGES = ["🏆", "⭐", "🎬", "🎥", "🎧", "📺", "🎙️", "🏈", "⚾", "🏀", "⚽", "🏐", "📅", "⏰", "🚀", "🔥", "💪", "🎉", "🥇", "🏅"];

export type AchievementDef = {
  rule: AchievementRule;
  count: number | null;
  period: string | null;
  showTypeId: number | null;
  positionId: number | null;
};

/** "20 shifts this school year on Linear broadcast as Camera", in words. */
export function ruleText(a: AchievementDef, names: { showType?: string | null; position?: string | null }) {
  const on = names.showType ? ` on ${names.showType}` : "";
  const as = names.position ? ` as ${names.position}` : "";
  switch (a.rule) {
    case "shifts": {
      const when = a.period === "calendar_year" ? " this calendar year" : a.period === "all_time" ? "" : " this school year";
      return `Work ${a.count ?? 1} ${a.count === 1 ? "shift" : "shifts"}${on}${as}${when}`;
    }
    case "availability":
      return `Turn in availability on time ${a.count ?? 1} ${a.count === 1 ? "month" : "months in a row"}`;
    case "first_position":
      return `Work a first shift at a new position${on}`;
    default:
      return "Given by an administrator";
  }
}

/** The school year a day is in, as "2026-27", and when it starts (August 1). */
export function schoolYear(day: string) {
  const y = Number(day.slice(0, 4));
  const start = Number(day.slice(5, 7)) >= 8 ? y : y - 1;
  return { key: `${start}-${String(start + 1).slice(2)}`, from: `${start}-08-01` };
}
