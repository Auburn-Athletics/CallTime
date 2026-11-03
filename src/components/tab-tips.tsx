"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Role } from "@/db/schema";

// First-run tips (Jake, 2026-11-03): the first time someone opens a tab, a short card says what the tab is
// for and the two or three things to try. "Got It" hides it for good on this device; Profile › Appearance
// has Show Tab Tips Again.

type Tip = { title: string; lines: string[] };
export const TIPS_KEY = "calltime-tips-seen";

const STAFF_TIPS: Record<string, Tip> = {
  "/": {
    title: "Your Dashboard",
    lines: [
      "The top card is the next game, counting down to Call Time.",
      "Clock in and out here, and answer polls and requests.",
      "Customize, beside the Dashboard title, picks which panels you see.",
    ],
  },
  "/schedule": {
    title: "The Schedule",
    lines: [
      "+ Add shift or click an empty day to add a game.",
      "Click a shift to pick its crew. Update saves; Publish also tells them.",
      "Check Schedule finds open spots and double-booked people before you publish.",
    ],
  },
  "/time-clock": {
    title: "Time Clock",
    lines: ["See who's on the clock right now.", "Approve clock-outs here before payroll.", "Add Clock Time fixes a missed punch."],
  },
  "/leave": {
    title: "Leave",
    lines: ["Requests show here and on the Dashboard's Leave requests button.", "Approving doesn't take someone off shifts they're already on."],
  },
  "/availability": { title: "Availability", lines: ["See when people can and can't work.", "Search several names at once to compare them."] },
  "/staff": {
    title: "Staff",
    lines: [
      "Add people, or send the Sign-up link to new hires.",
      "Each person's page has their positions, certifications and Season Stats.",
      "Show Types and Positions are tabs at the top.",
    ],
  },
  "/payroll": {
    title: "Payroll",
    lines: ["Pay Period has the units for Kronos.", "Time Sheets lists approved hours; download either as Excel or CSV."],
  },
  "/reports": { title: "Reports", lines: ["Pick a report with the buttons at the top.", "Click a column heading to sort it."] },
  "/admin": {
    title: "Admin settings",
    lines: ["Type in the search box to jump to any setting.", "The Setup checklist shows what's left to get your department going."],
  },
};

const EMPLOYEE_TIPS: Record<string, Tip> = {
  "/": {
    title: "Welcome to CallTime",
    lines: [
      "The card at the top is your next shift, with a countdown to Call Time.",
      "Clock in here when you get to work. It opens a few minutes before your shift.",
      "Under each upcoming shift you can release it, swap it, or see who you're working with.",
    ],
  },
  "/my": { title: "My Schedule", lines: ["All your published shifts.", "Add them to your phone's calendar with the calendar link."] },
  "/availability": { title: "Availability", lines: ["Mark the days and times you can't work.", "Schedulers see this when they build crews."] },
  "/leave": { title: "Leave", lines: ["Ask for days off here. You'll get a notification when it's approved."] },
};

function tipFor(path: string, role: Role, token: string): [string, Tip] | null {
  const tips = role === "employee" ? EMPLOYEE_TIPS : STAFF_TIPS;
  if (role === "employee" && path === `/my/${token}`) return ["/my", tips["/my"]];
  if (role === "employee" && path === `/my/${token}/availability`) return ["/availability", tips["/availability"]];
  if (path === "/") return ["/", tips["/"]];
  const key = Object.keys(tips).find((k) => k !== "/" && (path === k || path.startsWith(`${k}/`) || path.startsWith(`${k}?`)));
  return key ? [key, tips[key]] : null;
}

function seen(): string[] {
  try {
    return JSON.parse(localStorage.getItem(TIPS_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function TabTips({ role, token }: { role: Role; token: string }) {
  const path = usePathname();
  const found = tipFor(path, role, token);
  const key = found && `${role === "employee" ? "e" : "s"}:${found[0]}`;
  const [show, setShow] = useState(false);
  useEffect(() => setShow(!!key && !seen().includes(key)), [key]);
  if (!found || !show) return null;
  const [, tip] = found;
  const done = () => {
    try {
      localStorage.setItem(TIPS_KEY, JSON.stringify([...seen(), key]));
    } catch {}
    setShow(false);
  };
  return (
    <aside
      aria-label="Tips for this tab"
      className="pop-in mb-6 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4 print:hidden"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white" aria-hidden>
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3" />
        </svg>
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-display text-lg font-bold tracking-wide uppercase">{tip.title}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
          {tip.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn-primary btn-sm shrink-0" onClick={done}>
        Got It
      </button>
    </aside>
  );
}

/** Profile › Appearance: bring every tab's tips back on this device. */
export function ShowTipsAgain() {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary btn-sm"
      onClick={() => {
        try {
          localStorage.removeItem(TIPS_KEY);
        } catch {}
        setDone(true);
      }}
    >
      {done ? "Tips Will Show Again" : "Show Tab Tips Again"}
    </button>
  );
}
