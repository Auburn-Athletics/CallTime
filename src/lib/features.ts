// Parts of the app a department can turn off in Admin settings (Jake,
// 2026-10-15): employees clocking in, Slack on the Dashboard, weekly hour
// limits and availability due dates; Auto Clock-Out too (Jake, 2026-10-21). All on unless turned off. The server
// reads them with the time settings (src/db/index.ts), and the root layout
// hands the same values to the browser, so pay labels match on both sides.

// The Leave and Availability tabs too (Jake, 2026-10-21); with Availability off, Availability Due Dates is off as well.
// Matchup Preview on employees' upcoming shifts too (Jake, 2026-10-26).
export type Features = {
  clockIn: boolean;
  slack: boolean;
  hourLimits: boolean;
  availabilityDue: boolean;
  autoClockOut: boolean;
  leave: boolean;
  availability: boolean;
  matchup: boolean;
  /** Round 3 (Jake, 2026-11-01): Release Shift and picking up released or open shifts; Swap Shift; birthdays. */
  pickups: boolean;
  swaps: boolean;
  birthdays: boolean;
  /** Availability Reminders (Jake, 2026-11-18): 3 days and 1 day before availability is due. Off with Availability Due Dates. */
  availabilityReminders: boolean;
  /**
   * Walkthrough (Dec 7, Jake: make these choices on purpose): full-time staff see employees' emails and write Staff Notes,
   * and see crew phone numbers on the Game Day Board. On, as before, unless turned off.
   */
  staffContact: boolean;
  boardPhones: boolean;
  /** Position Checklists (Jake, 2026-12-08): off until an administrator turns them on (Auburn only). */
  checklists: boolean;
  /** Production Books (Jake, 2026-12-09): a Show at a Glance from each game's production book. Off until turned on (Auburn only). */
  productionBooks: boolean;
  /** What I've Earned (Jake, 2026-12-13): students see their own approved pay once a pay period is closed and confirmed. Off until turned on. */
  earnings: boolean;
  /** Also a What I've Earned link on students' Dashboard (Jake, 2026-12-14). Off until turned on; the profile button always shows. */
  earningsDashboard: boolean;
};
export const DEFAULT_FEATURES: Features = {
  clockIn: true,
  slack: true,
  hourLimits: true,
  availabilityDue: true,
  autoClockOut: true,
  leave: true,
  availability: true,
  matchup: true,
  pickups: true,
  swaps: true,
  birthdays: true,
  availabilityReminders: true,
  staffContact: true,
  boardPhones: true,
  checklists: false,
  productionBooks: false,
  earnings: false,
  earningsDashboard: false,
};

/** The app_settings key for each; the value is "off" when turned off and missing when on. */
export const FEATURE_KEYS: Record<keyof Features, string> = {
  clockIn: "clockIn",
  slack: "slackOn",
  hourLimits: "hourLimits",
  availabilityDue: "availabilityDueOn",
  autoClockOut: "autoClockOutOn",
  leave: "leaveOn",
  availability: "availabilityOn",
  matchup: "matchupOn",
  pickups: "pickupsOn",
  swaps: "swapsOn",
  birthdays: "birthdaysOn",
  availabilityReminders: "availabilityRemindersOn",
  staffContact: "staffContactOn",
  boardPhones: "boardPhonesOn",
  checklists: "checklistsOn",
  productionBooks: "productionBooksOn",
  earnings: "earningsOn",
  earningsDashboard: "earningsDashboardOn",
};

const holder = globalThis as unknown as { __FEATURES?: Features };
export const features = (): Features => holder.__FEATURES ?? DEFAULT_FEATURES;
export function setFeatures(f: Features) {
  holder.__FEATURES = f;
}
