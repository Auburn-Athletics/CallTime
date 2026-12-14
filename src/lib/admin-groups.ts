// Buttons inside Admin settings sections (Jake, 2026-11-02): related cards sit behind one button so each
// section stays short. Cards in no group stay on the section's main page. A card's id is its anchor (#id).

export type AdminGroup = { id: string; label: string; about: string; cards: string[] };

export const ADMIN_GROUPS: Record<string, AdminGroup[]> = {
  scheduling: [
    {
      id: "clock",
      label: "Clock-In/Clock Out",
      about:
        "Employees Clock In, late clock-ins, Auto Clock-Out, forgotten clock-outs, Tardy Warnings, Running Late, the Game Day Contact, and the Crew Picker.",
      cards: ["clock-in", "tardy-warnings", "running-late", "game-day-contact", "crew-picker"],
    },
    {
      id: "call-times",
      label: "Call Times",
      about: "Call Time Rules (each position's call time from the game time) and the New Game starting times.",
      cards: ["call-times", "game-defaults"],
    },
    {
      id: "releases",
      label: "Shift Release & Pickups",
      about: "Shift Releases and Pickups, and Shift Swaps.",
      cards: ["pickups", "swaps"],
    },
    {
      id: "availability",
      label: "Availability",
      about: "The Availability Tab, Availability Due Dates, and the Leave Tab.",
      cards: ["availability-tab", "availability-due", "leave-tab"],
    },
    {
      id: "earnings",
      label: "What I've Earned",
      about: "Whether students can see their own approved pay once a pay period is closed and confirmed.",
      cards: ["earnings"],
    },
    {
      id: "permissions",
      label: "Permissions",
      about: "Full-Time Staff Publishing, Alerts and Access, Roles, and who has which role.",
      cards: ["scheduler-publishing", "scheduler-alerts", "staff-access", "roles", "permissions"],
    },
  ],
  // Shift Details, Position Checklists and Production Books are what crew see on a shift, so they sit together (Jake, 2026-12-09).
  "shift-details": [
    {
      id: "templates",
      label: "Shift Detail Templates",
      about: "Where to start, whether a pass is needed, and the dress code, by show type and sport.",
      cards: ["shift-details"],
    },
    {
      id: "checklists",
      label: "Position Checklists",
      about: "Upload a checklist for each position that the person on the shift ticks off.",
      cards: ["checklists"],
    },
    {
      id: "production-books",
      label: "Production Books",
      about: "Production books for each game, Show at a Glance, and which positions see what.",
      cards: ["production-books"],
    },
  ],
  notifications: [
    {
      id: "email",
      label: "Email Notifications",
      about: "The Week Ahead, What Changed This Week, Coverage Outlook, Email Sender, and Feedback and Feature Requests.",
      cards: ["week-ahead", "changes-email", "coverage-outlook", "email-sender", "feedback-copy"],
    },
    {
      id: "push",
      label: "Push Notifications",
      about: "Shift Reminders, Quiet Hours starting times, and Birthdays.",
      cards: ["reminders", "quiet-hours", "birthdays"],
    },
    // Behind their own buttons too, so the section's main page stays short (Jake, 2026-11-03).
    {
      id: "who",
      label: "Who Can Get Notifications",
      about: "Who has push and email turned on, 10 people at a time, and Email Setup Steps for the rest.",
      cards: ["who-can-get"],
    },
    {
      id: "templates",
      label: "Message Templates",
      about: "The wording of each email and push notification.",
      cards: ["templates"],
    },
  ],
};

/** Anchors inside a card, and the card that holds them. */
const INSIDE: Record<string, string> = {
  late: "clock-in",
  "auto-clock-out": "clock-in",
  "forgotten-clock-outs": "clock-in",
  "availability-reminders": "availability-due",
};

/** The group a card is in (null: the section's main page). */
export function groupOf(section: string | null, id: string): string | null {
  const card = INSIDE[id] ?? id;
  return ADMIN_GROUPS[section ?? ""]?.find((g) => g.cards.includes(card))?.id ?? null;
}

/** The group asked for in the address, when it's one of the section's. */
export function pickGroup(section: string, asked: string | undefined): AdminGroup | null {
  return ADMIN_GROUPS[section]?.find((g) => g.id === asked) ?? null;
}

/** Where a setting is: its section, its group's button when it has one, and its card. */
export function adminHref(section: string | null, id?: string) {
  // Plain /admin opens on Setup while setup is unfinished, so Customization is always named (2026-11-14).
  section ??= "customization";
  const group = id ? groupOf(section, id) : null;
  const query = [section && `section=${section}`, group && `group=${group}`].filter(Boolean).join("&");
  return `/admin${query ? `?${query}` : ""}${id ? `#${id}` : ""}`;
}
