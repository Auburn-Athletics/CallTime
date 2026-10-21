// Parts of the app a department can turn off in Admin settings (Jake,
// 2026-10-15): employees clocking in, Slack on the Dashboard, weekly hour
// limits and availability due dates; Auto Clock-Out too (Jake, 2026-10-21). All on unless turned off. The server
// reads them with the time settings (src/db/index.ts), and the root layout
// hands the same values to the browser, so pay labels match on both sides.

export type Features = { clockIn: boolean; slack: boolean; hourLimits: boolean; availabilityDue: boolean; autoClockOut: boolean };
export const DEFAULT_FEATURES: Features = { clockIn: true, slack: true, hourLimits: true, availabilityDue: true, autoClockOut: true };

/** The app_settings key for each; the value is "off" when turned off and missing when on. */
export const FEATURE_KEYS: Record<keyof Features, string> = {
  clockIn: "clockIn",
  slack: "slackOn",
  hourLimits: "hourLimits",
  availabilityDue: "availabilityDueOn",
  autoClockOut: "autoClockOutOn",
};

const holder = globalThis as unknown as { __FEATURES?: Features };
export const features = (): Features => holder.__FEATURES ?? DEFAULT_FEATURES;
export function setFeatures(f: Features) {
  holder.__FEATURES = f;
}
