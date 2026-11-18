import type { NotifyEvent } from "@/db/schema";
import { formatDay, formatNumericDate, formatTime } from "@/lib/time";

// Notification templates (Jake, 2026-10-20): Admin settings › Notifications lets the
// department word each alert's email and push. Shared by the editor (live preview)
// and the server (sending), so nothing here may be server-only.

export type Template = { subject: string; body: string; pushTitle: string; pushBody: string };
export type Templates = Record<NotifyEvent, Template>;

/** One shift as the {shifts} placeholder writes it. */
export type TemplateShift = { title: string; position: string; startsAt: string; endsAt: string; venue?: string | null };

/** What a notification fills its template with. */
export type TemplateData = {
  firstName: string;
  lastName: string;
  /** Who made it happen (the administrator who published), or the app's name. */
  sender: string;
  /** The built-in one-line heading, like "Your schedule changed". */
  title: string;
  /** The built-in details, one or more lines. */
  details: string;
  link: string;
  shifts?: TemplateShift[];
  /** For reminders: "today at 4:30p". */
  starts?: string;
};

export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "first_name", label: "First name" },
  { key: "last_name", label: "Last name" },
  { key: "sender", label: "Who sent it" },
  { key: "title", label: "Heading" },
  { key: "details", label: "Details" },
  { key: "shifts", label: "Shifts" },
  { key: "starts", label: "Starts (reminders)" },
  { key: "link", label: "Link to CallTime" },
];

const OPEN = "[Open CallTime]({link})";

/** The starting wording for each alert, modeled on the department's old Humanity emails. */
export const STARTER_TEMPLATES: Templates = {
  published: {
    subject: "Your upcoming work schedule is posted",
    body: "Hi {first_name},\n\n{sender} has posted your upcoming work schedule.\n\nPlease sign in with the link below to see the full details:\n[Schedule]({link})\n\nHere are the details:\n\n{shifts}",
    pushTitle: "Your schedule is posted",
    pushBody: "{sender} posted your upcoming schedule. {details}",
  },
  changed: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{title}.\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  pickup: {
    subject: "Shifts available for pick-up",
    body: "Hi {first_name},\n\n{sender} has posted shifts you can pick up.\n\nThe following shifts have been posted as available for pick-up:\n\n{shifts}\n\n[Request This Shift]({link})",
    pushTitle: "Shifts available for pick-up",
    pushBody: "{details}",
  },
  shift24h: {
    subject: "Reminder: you have a shift coming up",
    body: `Hi {first_name},\n\nThis is a friendly reminder that you are scheduled on a shift that starts {starts}:\n\n{shifts}\n\n${OPEN}`,
    pushTitle: "Your shift is coming up",
    pushBody: "{details}",
  },
  shift60m: {
    subject: "Reminder: your shift starts {starts}",
    body: `Hi {first_name},\n\nThis is a friendly reminder that your shift starts {starts}:\n\n{shifts}\n\n${OPEN}`,
    pushTitle: "Your shift starts {starts}",
    pushBody: "{details}",
  },
  clockout: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  cert_expiring: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  achievement: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  // On your birthday (Jake, 2026-10-27).
  birthday: {
    subject: "Happy birthday, {first_name}! 🎂",
    body: "Happy birthday, {first_name}!\n\nEveryone at {sender} hopes you have a great day. 🎉",
    pushTitle: "Happy birthday, {first_name}! 🎂",
    pushBody: "Everyone at {sender} hopes you have a great day. 🎉",
  },
  birthday_wish: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  // A tardy warning (Jake, 2026-11-13).
  tardy: {
    subject: "{title}",
    body: `Hi {first_name},\n\n{details}\n\n${OPEN}`,
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  // Availability due soon (Jake, 2026-11-18).
  availability_due: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\n[Update My Availability]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  tardy_admin: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\n[Open their staff page]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  // Running Late on game day (Jake, 2026-11-17).
  running_late: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\n[Open the Game Day Board]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  // To administrators (Jake, 2026-10-21).
  released: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\n{shifts}\n\n[Open the Dashboard]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  pickup_asked: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\n{shifts}\n\nApprove or decline it from the Dashboard:\n[Open the Dashboard]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  leave_asked: {
    subject: "{title}",
    body: "Hi {first_name},\n\n{details}\n\nApprove or deny it from the Dashboard:\n[Open the Dashboard]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  poll_results: {
    subject: "{title}",
    body: "Hi {first_name},\n\nThe poll has closed. Here are the results:\n\n{details}\n\n[Open the Dashboard]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
  cert_expiring_admin: {
    subject: "{title}",
    body: "Hi {first_name},\n\nThese certifications need renewing:\n\n{details}\n\n[Open Certifications]({link})",
    pushTitle: "{title}",
    pushBody: "{details}",
  },
};

/** Saved templates over the starters, so a newly added alert or field always has wording. */
export function withStarters(saved: Partial<Record<NotifyEvent, Partial<Template>>> | null | undefined): Templates {
  const out = {} as Templates;
  for (const [event, starter] of Object.entries(STARTER_TEMPLATES) as [NotifyEvent, Template][]) {
    out[event] = { ...starter, ...Object.fromEntries(Object.entries(saved?.[event] ?? {}).filter(([, v]) => typeof v === "string")) };
  }
  return out;
}

/**
 * Shifts as blocks, the way the old schedule emails wrote them:
 *
 *   Utility
 *   11a – 5p
 *   11/08/2026
 *   --
 *   Volleyball vs. Lakeview
 */
export function shiftBlocks(shifts: TemplateShift[]) {
  return shifts
    .map((s) =>
      [
        s.position,
        `${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`,
        formatNumericDate(s.startsAt),
        "--",
        s.title,
        ...(s.venue ? [s.venue] : []),
      ].join("\n"),
    )
    .join("\n-----\n");
}

/** Fills in the {placeholders}. Unknown ones are left as typed. */
export function fillTemplate(text: string, data: TemplateData) {
  const values: Record<string, string> = {
    first_name: data.firstName,
    last_name: data.lastName,
    name: `${data.firstName} ${data.lastName}`.trim(),
    sender: data.sender,
    title: data.title,
    details: data.details,
    shifts: data.shifts?.length ? shiftBlocks(data.shifts) : data.details,
    starts: data.starts ?? "soon",
    link: data.link,
  };
  return text.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}

const LINK = /\[([^\]\n]+)\]\(([^)\s]*)\)/g;

/** The plain-text email: [Label](url) becomes "Label: url" (or just the label with no link to give). */
export const emailText = (text: string) =>
  text.replace(LINK, (_, label: string, url: string) => (url.startsWith("http") ? `${label}: ${url}` : label));

/** A push shows plain words: links become their labels and lines run together. */
export const pushText = (text: string) =>
  text
    .replace(LINK, "$1")
    .replace(/\n-----\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The HTML email: line breaks kept, [Label](url) as a link, bare web addresses linked too. */
export function emailHtml(text: string) {
  const html = escape(text)
    .replace(/\[([^\]\n]+)\]\((https?:[^)\s]+)\)/g, (_, label: string, url: string) => `<a href="${url}" style="color:#1d9bd1">${label}</a>`)
    .replace(/\[([^\]\n]+)\]\(([^)\s]*)\)/g, "$1")
    .replace(/(^|[\s>])(https?:\/\/[^\s<]+)/g, (_, pre: string, url: string) => `${pre}<a href="${url}" style="color:#1d9bd1">${url}</a>`)
    .replace(/\n/g, "<br>");
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#333">${html}</div>`;
}

/** Made-up data for the editor's preview. */
export function sampleData(link = "https://calltime.example/my"): TemplateData {
  const day = (n: number) => {
    const d = new Date(Date.now() + n * 86_400_000);
    return d.toISOString().slice(0, 10);
  };
  const shifts = [
    {
      title: "Women's Basketball vs. Bay City",
      position: "VB Director",
      startsAt: `${day(3)} 16:00:00`,
      endsAt: `${day(3)} 21:00:00`,
      venue: "University Arena",
    },
    { title: "Football vs. Mountain Tech", position: "VB Producer", startsAt: `${day(4)} 09:00:00`, endsAt: `${day(4)} 19:00:00` },
  ];
  return {
    firstName: "Taylor",
    lastName: "Nguyen",
    sender: "Alex Rivera",
    title: "Your schedule changed",
    details: shifts.map((s) => `${formatDay(s.startsAt)}: ${s.title}, ${s.position}, ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`).join("\n"),
    link,
    shifts,
    starts: `${formatDay(shifts[0].startsAt)} at ${formatTime(shifts[0].startsAt)}`,
  };
}
