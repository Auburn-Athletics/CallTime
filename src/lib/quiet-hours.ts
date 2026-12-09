// Quiet Hours (Jake, 2026-11-17): a person can stop push notifications overnight, for example 11 PM to 7 AM. Shift
// reminders and anything about a shift happening now still come through. What's held back goes by email instead,
// and it's always in the app. Nothing here is server-only, so the tests and the Profile form share it.

import { rules } from "@/lib/rules";
import type { NotifyEvent } from "@/db/schema";

/** Alerts that still push during quiet hours: they're about a shift starting or running now. */
export const PUSH_ANYWAY: readonly NotifyEvent[] = ["shift24h", "shift60m", "clockout", "running_late"];

/** What a person's Quiet Hours start as: 11 PM to 7 AM unless Admin settings › Notifications › Push says otherwise. */
export const quietDefault = () => {
  const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return { from: hour(rules().quietFrom), to: hour(rules().quietTo) };
};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isHm = (v: unknown): v is string => typeof v === "string" && HM.test(v);

/** Whether `time` (HH:MM) is in the quiet window from `from` to `to`, which can run past midnight. */
export function inQuietHours(time: string, from: string | null, to: string | null): boolean {
  if (!isHm(from) || !isHm(to) || from === to) return false;
  return from < to ? time >= from && time < to : time >= from || time < to;
}
