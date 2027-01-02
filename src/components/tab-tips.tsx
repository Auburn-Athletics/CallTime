"use client";

import { setTipsHidden } from "@/app/actions/tips";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Role } from "@/db/schema";

// First-run tips (Jake, 2026-11-03): the first tab someone opens shows a short card saying what the tab is
// for and the two or three things to try (only the first since 2026-11-26). "Got It" hides it for good on this device; Profile › Appearance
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
      "+ Add Game, or click an empty day, to add a game.",
      "Click a shift to pick its crew. Update saves; Publish also tells them.",
      "Check Schedule (under Tools on a phone) finds open spots and double-booked people before you publish.",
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
    lines: ["Requests show here and under Requests at the top of every page.", "Approving doesn't take someone off shifts they're already on."],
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
    lines: ["Pay Period has the units for Kronos. Clear Fix Before Payroll first, then download.", "Pay Rates has every rate in one place."],
  },
  "/reports": { title: "Reports", lines: ["Pick a report with the buttons at the top.", "Click a column heading to sort it."] },
  "/admin": {
    title: "Admin settings",
    lines: ["Type in the search box to jump to any setting.", "The Setup checklist shows what's left to get your department going."],
  },
};

// Schedulers get their own wording where the administrator tips name things they don't have (walkthrough, 2026-11-13).
const SCHEDULER_TIPS: Record<string, Tip> = {
  ...STAFF_TIPS,
  "/": {
    title: "Your Dashboard",
    lines: ["The top card is the next game, counting down to Call Time.", "Clock in and out here, and answer polls and swap requests."],
  },
  "/schedule": {
    title: "The Schedule",
    lines: [
      "+ Add Training adds a training or Office Hours for the positions you oversee.",
      "Click a shift to pick its crew. Update saves it; Publish tells the crew for your trainings and Office Hours.",
      "Check Schedule (under Tools on a phone) finds open spots and double-booked people.",
    ],
  },
  // Walkthrough (Dec 7): full-time staff only see their own leave, and the Board is the only Time Clock page they open.
  "/leave": {
    title: "Leave",
    lines: ["Ask for your own days off here.", "An administrator approves requests. You'll get a notification when it's decided."],
  },
  "/time-clock": {
    title: "Game Day Board",
    lines: ["Who's called for today's games, who's here and who's late.", "It updates by itself, so it works on a control room screen."],
  },
  "/staff": {
    title: "Staff",
    lines: ["Search for anyone on the crew.", "Each person's page has their positions, certifications and Season Stats."],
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
  "/my": { title: "My Schedule", lines: ["Your shifts, coming up and past.", "The calendar link at the bottom adds them to your phone's calendar."] },
  "/availability": { title: "Availability", lines: ["Mark the days and times you can't work.", "Full-time staff see this when they build crews."] },
  "/leave": { title: "Leave", lines: ["Ask for days off here. You'll get a notification when it's approved."] },
};

function tipFor(path: string, role: Role, token: string): [string, Tip] | null {
  const tips = role === "employee" ? EMPLOYEE_TIPS : role === "scheduler" ? SCHEDULER_TIPS : STAFF_TIPS;
  if (role === "employee" && (path === "/my" || path === `/my/${token}`)) return ["/my", tips["/my"]];
  if (role === "employee" && (path === "/my/availability" || path === `/my/${token}/availability`)) return ["/availability", tips["/availability"]];
  if (role === "employee" && (path === "/my/leave" || path === `/my/${token}/leave`)) return ["/leave", tips["/leave"]];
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

type TipsState = { found: [string, Tip] | null; key: string | null; dismissed: boolean | null; dismiss: () => void; dismissAll: () => void };
const TipsContext = createContext<TipsState>({ found: null, key: null, dismissed: null, dismiss: () => {}, dismissAll: () => {} });
/** In the seen list: every tab's card is put away (Hide All Tips). The ? beside each title still opens them. */
const ALL = "*";

export function TipsProvider({
  role,
  token,
  hidden = false,
  children,
}: {
  role: Role;
  token: string;
  /** Put away on any device: saved for the person (Nov 27 list, Jake), not only this browser. */
  hidden?: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const found = tipFor(path, role, token);
  const key = found && `${role === "employee" ? "e" : role === "scheduler" ? "c" : "s"}:${found[0]}`;
  // null until the browser has read what was seen, so neither the card nor the ? flashes.
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  // One card is enough (fresh-eyes review, Jake 2026-11-26): once Got It is clicked on any tab, the other tabs don't open
  // with a card either. Their tips stay one tap away under the ? beside the page title.
  useEffect(() => setDismissed(hidden || !key || seen().length > 0), [key, hidden]);
  const dismiss = () => {
    try {
      if (key) localStorage.setItem(TIPS_KEY, JSON.stringify([...seen(), key]));
    } catch {}
    setDismissed(true);
    setTipsHidden(true).catch(() => {});
  };
  const dismissAll = () => {
    try {
      localStorage.setItem(TIPS_KEY, JSON.stringify([...seen(), ALL]));
    } catch {}
    setDismissed(true);
    setTipsHidden(true).catch(() => {});
  };
  return <TipsContext.Provider value={{ found, key, dismissed, dismiss, dismissAll }}>{children}</TipsContext.Provider>;
}

const BULB = (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3" />
  </svg>
);

/**
 * The first-time card, above the page: one line until opened, so the page starts near the top, with Hide All Tips
 * for people who don't want them on any tab (walkthrough, 2026-11-13; it was a three-line box on every tab).
 */
export function TabTips() {
  const { found, dismissed, dismiss, dismissAll } = useContext(TipsContext);
  const [open, setOpen] = useState(false);
  if (!found || dismissed !== false) return null;
  const [, tip] = found;
  return (
    <aside aria-label="Tips for this tab" className="pop-in mb-4 rounded-xl border border-accent/30 bg-accent/5 px-3 py-2 text-sm print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-white [&_svg]:h-4 [&_svg]:w-4" aria-hidden>
          {BULB}
        </span>
        <p className="min-w-[12rem] flex-1 text-slate-700 sm:min-w-0 sm:truncate" title={`${tip.title}: ${tip.lines[0]}`}>
          <span className="font-semibold text-slate-900">{tip.title}:</span> {tip.lines[0]}
        </p>
        <div className="ml-auto flex items-center gap-1">
          {tip.lines.length > 1 && (
            <button
              type="button"
              aria-expanded={open}
              className="tap rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900"
              onClick={() => setOpen((o) => !o)}
            >
              {open ? "Less" : "More Tips"}
            </button>
          )}
          <button
            type="button"
            className="tap rounded-md px-2 py-1 text-xs font-medium text-slate-600 hover:bg-white/70 hover:text-slate-900"
            onClick={dismissAll}
          >
            Hide All Tips
          </button>
          <button type="button" className="btn-primary btn-sm tap" onClick={dismiss}>
            Got It
          </button>
        </div>
      </div>
      {open && (
        <ul className="mt-2 list-disc space-y-0.5 pl-12 text-slate-700">
          {tip.lines.slice(1).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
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
          <ul className="mt-1 list-disc space-y-1 pl-6 text-slate-700">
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
        setTipsHidden(false).catch(() => {});
        setDone(true);
      }}
    >
      {done ? "Tips Will Show Again" : "Show Tab Tips Again"}
    </button>
  );
}
