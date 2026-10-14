import type { NotifyChannel, NotifyEvent } from "@/db/schema";

// The ways crew can be notified and what about. Shared by the settings screen and the server.

// Text messages are left out on purpose until there's a free way to send them
// (Jake, 2026-10-13); the "sms" channel stays in the database for later.
export const CHANNELS: { id: Exclude<NotifyChannel, "sms">; label: string }[] = [
  { id: "email", label: "Email" },
  { id: "push", label: "Push notification" },
];

export const EVENTS: { id: NotifyEvent; label: string }[] = [
  { id: "published", label: "Upcoming schedule is posted" },
  { id: "changed", label: "Changes are made to my schedule" },
  { id: "pickup", label: "A position is available for pick up" },
  { id: "shift24h", label: "My shift starts in 24 hours" },
  { id: "shift60m", label: "My shift starts in 60 minutes" },
  { id: "clockout", label: "I'm still clocked in after my shift ends" },
];

/** For each channel, the alerts that are on. */
export type NotifyPrefs = Record<(typeof CHANNELS)[number]["id"], NotifyEvent[]>;
