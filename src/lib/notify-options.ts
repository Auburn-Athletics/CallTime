import type { NotifyChannel, NotifyEvent } from "@/db/schema";
import { features } from "@/lib/features";
import { DEFAULT_RULES, duration, rules } from "@/lib/rules";

// The ways crew can be notified and what about. Shared by the settings screen and the server.

// Text messages are left out on purpose until there's a free way to send them
// (Jake, 2026-10-13); the "sms" channel stays in the database for later.
export const CHANNELS: { id: Exclude<NotifyChannel, "sms">; label: string }[] = [
  { id: "email", label: "Email" },
  { id: "push", label: "Push notification" },
];

export const EVENTS: { id: NotifyEvent; label: string; adminOnly?: boolean }[] = [
  { id: "published", label: "Upcoming schedule is posted" },
  { id: "changed", label: "Changes are made to my schedule" },
  { id: "pickup", label: "A position is available for pick up" },
  // Their times are the department's (Admin settings › Notifications › Shift Reminders), so the labels follow them.
  {
    id: "shift24h",
    get label() {
      return `My shift starts in ${duration(rules().reminderFirst ?? DEFAULT_RULES.reminderFirst!)}`;
    },
  },
  {
    id: "shift60m",
    get label() {
      return `My shift starts in ${duration(rules().reminderSecond ?? DEFAULT_RULES.reminderSecond!)}`;
    },
  },
  { id: "clockout", label: "I'm still clocked in after my shift ends" },
  { id: "cert_expiring", label: "My certification is about to expire" },
  { id: "achievement", label: "I unlock an achievement" },
  // Jake, 2026-10-27.
  { id: "birthday", label: "It's my birthday (a happy birthday greeting)" },
  { id: "birthday_wish", label: "A coworker wishes me a happy birthday" },
  // Jake, 2026-11-13.
  { id: "tardy", label: "I've been late too many times this semester" },
  // Jake, 2026-11-18.
  { id: "availability_due", label: "My availability is due soon and I haven't put it in" },
  // Administrators only (Jake, 2026-10-21).
  { id: "released", label: "Someone releases a shift", adminOnly: true },
  { id: "pickup_asked", label: "Someone asks to pick up a shift", adminOnly: true },
  { id: "leave_asked", label: "Someone requests leave", adminOnly: true },
  { id: "poll_results", label: "A poll closes (the results)", adminOnly: true },
  { id: "cert_expiring_admin", label: "Someone's certification is about to expire", adminOnly: true },
  { id: "tardy_admin", label: "Someone has been late too many times this semester", adminOnly: true },
  // Jake, 2026-11-17.
  { id: "running_late", label: "Someone says they're running late on game day", adminOnly: true },
];

/** The alerts someone can get: administrators also get the ones about requests waiting on them. */
export const eventsFor = (admin: boolean) =>
  EVENTS.filter(
    (e) =>
      (admin || !e.adminOnly) &&
      // A reminder the department turned off isn't offered.
      !(e.id === "shift24h" && rules().reminderFirst === null) &&
      !(e.id === "shift60m" && rules().reminderSecond === null) &&
      !(e.id === "availability_due" && !features().availabilityReminders),
  );

/** For each channel, the alerts that are on. */
export type NotifyPrefs = Record<(typeof CHANNELS)[number]["id"], NotifyEvent[]>;
