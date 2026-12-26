"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import type { FeedbackKind } from "@/app/feedback-actions";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { HeaderRequests, type RequestLink } from "@/components/header-requests";
import { GlobalSearch } from "@/components/global-search";
import { pillText } from "@/lib/colors";
import { Brand, someoneElsesLink } from "@/components/nav";
import { Avatar } from "@/components/ui";
import type { Role } from "@/db/schema";
import type { AdminRequests } from "@/lib/data";

type Me = { id: number; firstName: string; lastName: string; photoVersion: string | null; role: Role; scheduleToken: string };

/**
 * The signed-in person's photo in the top right, opening Profile, Admin
 * settings (administrators), Leave Feedback, Request a Feature and Sign out. On phones the department logo sits
 * top left, since there is no sidebar. The row spans the page and takes the
 * secondary color from Admin settings when one is set; on phones it always
 * has a color, the header color otherwise (Jake, 2026-10-15). On an
 * administrator's dashboard it also has the shift release, open shift and
 * leave request buttons.
 */
export function AccountMenu({
  me,
  logoUrl,
  departmentName = null,
  navColor,
  navText,
  topColor,
  topText,
  requests,
  requestKinds,
  requestLinks = [],
  unread = 0,
}: {
  me: Me | null;
  /** Notifications not yet seen on the Notifications page. */
  unread?: number;
  requests?: AdminRequests | null;
  /** Which buttons to show: shift requests, leave, or both (administrators get both). */
  requestKinds?: { shifts: boolean; leave: boolean };
  /** Other things waiting, like time sheets and new profiles: links to where they're approved. */
  requestLinks?: RequestLink[];
  logoUrl: string | null;
  departmentName?: string | null;
  navColor: string;
  navText: string;
  topColor: string | null;
  topText: string | null;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackKind | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  useEffect(() => setOpen(false), [pathname]);

  const spacer = <div className="h-4" />;
  if (pathname.startsWith("/join") || pathname.startsWith("/sign-in")) return spacer;
  if (someoneElsesLink(pathname, me?.scheduleToken)) return spacer;

  // Without a secondary color the row sits on the page background on computers, as before.
  const bar = (inner: React.ReactNode) => (
    <header
      className={`mb-4 bg-(--bar) py-2 text-(--bar-text) ${topColor ? "" : "md:mb-2 md:bg-transparent md:pt-4 md:pb-0 md:text-inherit"} print:hidden`}
      data-on-page={topColor ? undefined : ""}
      style={
        {
          "--bar": topColor ?? navColor,
          "--bar-text": topColor ? topText : navText,
          "--pill-text": pillText(topColor ?? navColor, (topColor ? topText : navText) ?? "#ffffff"),
        } as React.CSSProperties
      }
    >
      {inner}
    </header>
  );
  if (!me) {
    return bar(
      <div className="mx-auto flex max-w-6xl justify-end px-4 md:px-8">
        <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`} className="btn-secondary btn-sm">
          Sign In
        </Link>
      </div>,
    );
  }

  return bar(
    <div ref={box} className="relative mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 md:px-8">
      {/* Logos are made for the tab bar's color, so on phones the logo sits on a chip of that color. */}
      <Link
        href="/"
        style={logoUrl ? { background: navColor } : undefined}
        className={`min-w-0 text-base font-semibold tracking-tight md:invisible ${topColor ? "" : "md:text-brand"} ${logoUrl ? "rounded-lg px-3 py-2" : ""}`}
      >
        <Brand logoUrl={logoUrl} name={departmentName} className="max-h-8" />
      </Link>
      <div className="flex items-center gap-2 sm:gap-3">
        {/* On every page, not only the Dashboard (walkthrough, 2026-11-13). */}
        <GlobalSearch light={!!topColor} />
        {requests && <HeaderRequests data={requests} kinds={requestKinds} links={requestLinks} />}
        {/* The in-app inbox (Nov 27 list, Jake): "your request was approved" and the like, for everyone. */}
        <Link
          href="/notifications"
          title="Notifications"
          aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
          className="tap bar-pill relative flex items-center justify-center rounded-full px-2 py-2 text-sm font-semibold shadow-sm sm:py-1"
        >
          <svg
            viewBox="0 0 20 20"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M5 8a5 5 0 0 1 10 0c0 4 1.5 5.5 1.5 5.5h-13S5 12 5 8" />
            <path d="M8.5 16.5a1.6 1.6 0 0 0 3 0" />
          </svg>
          {unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs leading-5 font-semibold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={`${me.firstName[0]}${me.lastName[0]}, account menu for ${me.firstName} ${me.lastName}`}
          className="flex items-center gap-1 rounded-full p-0.5 ring-brand/30 hover:ring-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        >
          <Avatar person={me} size={40} />
          <svg
            viewBox="0 0 20 20"
            className={`h-4 w-4 transition-transform opacity-80 ${topColor ? "" : "md:text-slate-500 md:opacity-100"} ${open ? "rotate-180" : ""}`}
            fill="currentColor"
            aria-hidden
          >
            <path d="M5 8l5 5 5-5z" />
          </svg>
        </button>
      </div>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-4 z-30 md:right-8 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
        >
          <div className="flex items-center gap-3 border-b border-slate-100 p-4">
            <Avatar person={me} size={56} />
            <p className="min-w-0 font-semibold">
              {me.lastName}, {me.firstName}
            </p>
          </div>
          <Link href="/profile" role="menuitem" className="block px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Profile
          </Link>
          <Link
            href="/notifications"
            role="menuitem"
            className="block border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Notifications{unread ? ` (${unread} new)` : ""}
          </Link>
          {/* Answers for every tab, and what's new (Jake, 2026-11-13). */}
          <Link
            href="/help"
            role="menuitem"
            className="block border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Help
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setFeedback("feedback");
            }}
            className="block w-full border-t border-slate-100 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Leave Feedback
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setFeedback("feature");
            }}
            className="block w-full border-t border-slate-100 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Request a Feature
          </button>
          {me.role === "admin" && (
            <Link
              href="/admin"
              role="menuitem"
              className="block border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Admin settings
            </Link>
          )}
          <form action={signOut}>
            <button
              role="menuitem"
              className="block w-full border-t border-slate-100 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
          </form>
        </div>
      )}
      <FeedbackDialog kind={feedback} name={`${me.firstName} ${me.lastName}`} onClose={() => setFeedback(null)} />
    </div>,
  );
}
