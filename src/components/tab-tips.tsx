"use client";

import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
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
    lines: [
      "See who's on the clock right now. Game Day Board is the same, live, for a control room screen.",
      "Mark a No-show once a shift has started and they haven't come.",
      "Approve clock-outs before payroll; Add Clock Time fixes a missed punch.",
    ],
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

// Look upgrade (Jake, 2026-11-05): once Got It is clicked, the card is gone and a small ? beside the page
// title opens the same tips in a pop-over, so the page title is the first thing on every tab.

type TipsState = { found: [string, Tip] | null; key: string | null; dismissed: boolean | null; dismiss: () => void };
const TipsContext = createContext<TipsState>({ found: null, key: null, dismissed: null, dismiss: () => {} });

export function TipsProvider({ role, token, children }: { role: Role; token: string; children: React.ReactNode }) {
  const path = usePathname();
  const found = tipFor(path, role, token);
  const key = found && `${role === "employee" ? "e" : "s"}:${found[0]}`;
  // null until the browser has read what was seen, so neither the card nor the ? flashes.
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => setDismissed(!key || seen().includes(key)), [key]);
  const dismiss = () => {
    try {
      if (key) localStorage.setItem(TIPS_KEY, JSON.stringify([...seen(), key]));
    } catch {}
    setDismissed(true);
  };
  return <TipsContext.Provider value={{ found, key, dismissed, dismiss }}>{children}</TipsContext.Provider>;
}

const BULB = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3" />
  </svg>
);

/** The first-time card, above the page. */
export function TabTips() {
  const { found, dismissed, dismiss } = useContext(TipsContext);
  if (!found || dismissed !== false) return null;
  const [, tip] = found;
  return (
    <aside
      aria-label="Tips for this tab"
      className="pop-in mb-6 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent/5 p-4 print:hidden"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white" aria-hidden>
        {BULB}
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-display text-lg font-bold tracking-wide">{tip.title}</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-slate-700">
          {tip.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn-primary btn-sm shrink-0" onClick={dismiss}>
        Got It
      </button>
    </aside>
  );
}

/** The ? beside the page title, once the card has been put away. */
export function TipButton() {
  const { found, dismissed } = useContext(TipsContext);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  if (!found || dismissed !== true) return null;
  const [, tip] = found;
  return (
    <div ref={ref} className="relative print:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Tips: ${tip.title}`}
        title="Tips for this tab"
        onClick={() => setOpen((o) => !o)}
        className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-300 text-sm font-semibold text-slate-500 hover:border-accent hover:text-accent"
      >
        ?
      </button>
      {open && (
        <div className="pop-in absolute top-9 left-0 z-30 w-72 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-lg">
          <p className="font-display text-lg font-bold tracking-wide">{tip.title}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
            {tip.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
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
