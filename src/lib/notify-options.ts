import type { NotifyChannel, NotifyEvent } from "@/db/schema";

// The ways crew can be notified and what about. Shared by the settings screen and the server.

export const CHANNELS: { id: NotifyChannel; label: string }[] = [
  { id: "sms", label: "Text message" },
  { id: "email", label: "Email" },
  { id: "push", label: "Push notification" },
];

export const EVENTS: { id: NotifyEvent; label: string }[] = [
  { id: "published", label: "Upcoming schedule is posted" },
  { id: "changed", label: "Changes are made to my schedule" },
  { id: "pickup", label: "A position is available for pick up" },
  { id: "shift24h", label: "My shift starts in 24 hours" },
  { id: "shift60m", label: "My shift starts in 60 minutes" },
];

/** For each channel, the alerts that are on. */
export type NotifyPrefs = Record<NotifyChannel, NotifyEvent[]>;
