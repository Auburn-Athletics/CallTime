"use client";

import type { TabKey, TabNames } from "@/lib/tab-names";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { Role } from "@/db/schema";
import type { Branding } from "@/lib/settings";

/** `color` is the tab's own color: its icon tile and the bar beside it when it's open (Jake, 2026-10-14). */
/** `power`: an administrator tab that an added role with that job also gets (Admin settings › Roles). */
type Item = { href: string; label: string; short?: string; icon: string; color: string; min: Role; power?: string; to?: string };

const ITEMS: Item[] = [
  { href: "/", label: "Dashboard", short: "Home", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10", color: "#f97316", min: "scheduler" },
  { href: "/schedule", label: "Schedule", icon: "M4 6h16M4 6v14h16V6M8 3v6M16 3v6M4 11h16", color: "#38bdf8", min: "scheduler" },
  {
    href: "/time-clock",
    label: "Time Clock",
    short: "Clock",
    icon: "M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18",
    color: "#facc15",
    min: "admin",
    power: "timeClock",
  },
  // An airplane, for vacation (Jake, 2026-10-14).
  {
    href: "/leave",
    label: "Leave",
    icon: "M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z",
    color: "#fb7185",
    min: "scheduler",
  },
  {
    href: "/availability",
    label: "Availability",
    short: "Availability",
    icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4",
    color: "#34d399",
    min: "scheduler",
  },
  {
    href: "/staff",
    label: "Staff",
    icon: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6M20 19v-1a3 3 0 00-2-2.8M4 19v-1a3 3 0 012-2.8",
    color: "#a78bfa",
    min: "scheduler",
  },
  {
    href: "/payroll",
    label: "Payroll",
    icon: "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3",
    color: "#a3e635",
    min: "admin",
    power: "payroll",
  },
  { href: "/reports", label: "Reports", icon: "M5 20V10M12 20V4M19 20v-7", color: "#e879f9", min: "admin", power: "payroll" },
];

// Phones show at most this many tabs; the rest go under More, so the bar fits a small phone (2026-10-22).
const PHONE_TABS = 5;
const MORE_ICON = "M4 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0";

const RANK: Record<Role, number> = { employee: 0, scheduler: 1, admin: 2 };

// My Schedule has its own icon and color, so it can't be mistaken for the Schedule tab beside it (design review, 2026-12-23).
const MY_SCHEDULE_ICON = "M4 6h16M4 6v14h16V6M8 3v6M16 3v6M4 11h16M9 16l2 2 4-4";
// Employees get their own schedule, leave and availability, at plain addresses (Jake, 2026-11-26).
const employeeItems = (): Item[] => [
  { ...ITEMS[0], min: "employee" },
  { href: "/my", label: "My Schedule", short: "Schedule", icon: MY_SCHEDULE_ICON, color: "#06b6d4", min: "employee" },
  // Their own Leave tab (walkthrough, 2026-11-13): Help said "Open Leave" but students had none.
  { href: "/my/leave", label: "Leave", icon: ITEMS[3].icon, color: ITEMS[3].color, min: "employee" },
  { href: "/my/availability", label: "Availability", short: "Availability", icon: ITEMS[4].icon, color: ITEMS[4].color, min: "employee" },
];

/**
 * An employee's tabs (Dec 7 list, Jake: the Leave tab was wrong for employees with added permissions). Everyone gets their own
 * Leave tab; someone whose role may Approve Leave gets the Leave page that approves it instead (it has their own requests
 * too), and a role with Time Clock, Payroll or Reports gets those tabs, so the sidebar and the phone's tab bar match
 * what the person is allowed to open.
 */
function employeeTabs(powers: string[]): Item[] {
  const own = employeeItems();
  const extra = ITEMS.filter((i) => !!i.power && powers.includes(i.power) && i.href !== "/leave");
  const tabs = own.map((i) => (i.href === "/my/leave" && powers.includes("leave") ? ITEMS[3] : i));
  return [...tabs, ...extra];
}

/**
 * A My schedule link (/my/<token>/…) that isn't this person's own: no tabs, as when signed out. Their own tabs use the
 * plain /my, /my/leave and /my/availability addresses (Jake, 2026-11-26), so the private link stays out of the address bar.
 */
export function someoneElsesLink(pathname: string, ownToken: string | null | undefined) {
  const m = /^\/my\/([^/]+)/.exec(pathname);
  if (!m || m[1] === "leave" || m[1] === "availability") return false;
  return m[1] !== ownToken;
}

/** `myShifts`: a scheduler or administrator who also has shifts, so they get My Schedule too (Jake, 2026-11-26). */
export type NavViewer = { role: Role; scheduleToken: string; powers?: string[]; myShifts?: boolean } | null;

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

/**
 * The tab's icon in its own color. Only the open tab gets the filled tile, so the sidebar's colors don't compete
 * with the show type colors on the schedule (look upgrade, Jake 2026-11-05; every tile was filled before).
 */
function IconTile({ item, on }: { item: Item; on: boolean }) {
  return (
    <span
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${on ? "text-slate-900 shadow-sm" : ""}`}
      style={on ? { background: item.color } : { color: item.color, boxShadow: `inset 0 0 0 1.5px ${item.color}66` }}
    >
      <Icon d={item.icon} className="h-[18px] w-[18px]" />
    </span>
  );
}

/** The tab bars: a sidebar on desktop, a bottom bar on phones, in the department's color (Admin settings). */
/** `hidden`: tabs a department turned off in Admin settings (Time Clock, Leave, Availability). */
export function Nav({
  me,
  branding,
  badges = {},
  badgeLinks = {},
  hidden = [],
  names = {},
}: {
  me: NavViewer;
  branding: Branding;
  badges?: Record<string, number>;
  /** Where a tab goes while it has a count: Time Clock opens the time sheets waiting (walkthrough, 2026-11-13). */
  badgeLinks?: Record<string, string>;
  hidden?: string[];
  /** Tab names the department changed (Admin settings › Customization). */
  names?: TabNames;
}) {
  const pathname = usePathname();
  // Signed-out pages (sign-in, new-hire sign-up, a crew link opened without signing in) have no tabs.
  if (!me || pathname.startsWith("/join") || pathname.startsWith("/sign-in")) return null;
  if (someoneElsesLink(pathname, me.scheduleToken)) return null;
  const named = (i: Item): Item => {
    const key = (
      i.href.startsWith("/my/") ? (i.href.endsWith("/availability") ? "/availability" : i.href.endsWith("/leave") ? "/leave" : "/my") : i.href
    ) as TabKey;
    const name = names[key];
    return name ? { ...i, label: name, short: name } : i;
  };
  const items = (
    me.role === "employee"
      ? employeeTabs(me.powers ?? []).filter((i) => !hidden.some((h) => h !== "/" && i.href.endsWith(h)))
      : ITEMS.filter((i) => (RANK[me.role] >= RANK[i.min] || (!!i.power && !!me.powers?.includes(i.power))) && !hidden.includes(i.href)).flatMap(
          (i) =>
            i.href === "/" && me.myShifts
              ? [i, { ...employeeItems()[1], short: "Mine" }]
              : // Schedulers without the Time Clock get the Game Day Board, read-only (Jake, 2026-11-26).
                i.href === "/schedule" && me.role === "scheduler" && !me.powers?.includes("timeClock") && !hidden.includes("/time-clock")
                ? [i, { ...ITEMS[2], href: "/time-clock/board", label: "Game Day Board", short: "Game Day", min: "scheduler" as Role }]
                : [i],
        )
  )
    .map(named)
    .map((i) => (badges[i.href] && badgeLinks[i.href] ? { ...i, to: badgeLinks[i.href] } : i));
  const active = (href: string) =>
    href === "/" || href === "/my" ? pathname === href : pathname.startsWith(href) || (href === "/schedule" && pathname.startsWith("/events"));
  const colors = { background: branding.navColor, color: branding.navText };

  return (
    <>
      {/* Desktop sidebar */}
      <aside aria-label="Tabs" style={colors} className="hidden w-56 shrink-0 px-3 md:block print:hidden">
        {/* The tabs stay on screen while the page scrolls (Jake, 2026-10-16). */}
        <div className="sticky top-0 flex max-h-screen flex-col overflow-y-auto py-6">
          <Link href={items[0].href} className="mb-8 flex justify-center px-3 text-center text-lg font-semibold tracking-tight">
            <Brand logoUrl={branding.logoUrl} name={branding.departmentName} withName />
          </Link>
          <nav className="flex flex-col gap-1">
            {items.map((item) => {
              const on = active(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.to ?? item.href}
                  className={`nav-item relative flex items-center gap-3 rounded-lg py-1.5 pr-3 pl-3 text-sm font-medium ${on ? "nav-item-active" : ""}`}
                >
                  {/* The open tab's color bar. */}
                  <span
                    className={`absolute top-1 bottom-1 left-0 w-1 rounded-full transition-opacity ${on ? "opacity-100" : "opacity-0"}`}
                    style={{ background: item.color }}
                    aria-hidden
                  />
                  <IconTile item={item} on={on} />
                  <span className={on ? "" : "opacity-80"}>{item.label}</span>
                  <Badge n={badges[item.href]} className="ml-auto" />
                </Link>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Phone bottom tab bar */}
      <PhoneBar items={items} active={active} badges={badges} colors={colors} />
    </>
  );
}

/** The phone's bottom bar: the first tabs, then More with the rest when they don't all fit. */
function PhoneBar({
  items,
  active,
  badges,
  colors,
}: {
  items: Item[];
  active: (href: string) => boolean;
  badges: Record<string, number>;
  colors: { background: string; color: string };
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // Close the More list after moving to another page.
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const split = items.length > PHONE_TABS;
  const shown = split ? items.slice(0, PHONE_TABS - 1) : items;
  const more = split ? items.slice(PHONE_TABS - 1) : [];
  const moreOn = more.some((i) => active(i.href));
  const moreBadge = more.reduce((n, i) => n + (badges[i.href] ?? 0), 0);
  const moreItem: Item = { href: "#more", label: "More", icon: MORE_ICON, color: "#cbd5e1", min: "employee" };
  const tab = "relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] leading-tight font-medium";

  return (
    <>
      {open && (
        <>
          <button type="button" aria-label="Close" className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setOpen(false)} />
          <div
            id="more-tabs"
            style={colors}
            className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 rounded-t-xl border-t border-black/10 p-2 shadow-lg md:hidden print:hidden"
          >
            {more.map((item) => {
              const on = active(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.to ?? item.href}
                  onClick={() => setOpen(false)}
                  className={`nav-item flex min-h-12 items-center gap-3 rounded-lg px-3 text-base font-medium ${on ? "nav-item-active" : ""}`}
                >
                  <IconTile item={item} on={on} />
                  <span>{item.label}</span>
                  <Badge n={badges[item.href]} className="ml-auto" />
                </Link>
              );
            })}
          </div>
        </>
      )}
      <nav
        aria-label="Tabs"
        style={colors}
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-black/10 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        {shown.map((item) => {
          const on = active(item.href);
          return (
            <Link key={item.href} href={item.to ?? item.href} className={`${tab} ${on ? "nav-item-active" : ""}`}>
              <TabFace item={item} on={on} badge={badges[item.href]} />
            </Link>
          );
        })}
        {split && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls="more-tabs"
            onClick={() => setOpen((o) => !o)}
            className={`${tab} ${moreOn || open ? "nav-item-active" : ""}`}
          >
            <TabFace item={moreItem} on={moreOn || open} badge={moreBadge} />
          </button>
        )}
      </nav>
    </>
  );
}

/** A phone tab's icon, badge, label and (when open) color bar. */
function TabFace({ item, on, badge }: { item: Item; on: boolean; badge?: number }) {
  return (
    <>
      {/* The open tab's color bar, along the top. */}
      {on && <span className="absolute inset-x-2 top-0 h-[3px] rounded-b-full" style={{ background: item.color }} aria-hidden />}
      <span className="relative">
        <span className={on ? "" : "opacity-90"} style={{ color: item.color }}>
          <Icon d={item.icon} />
        </span>
        <Badge n={badge} quiet className="absolute -top-1.5 left-3" />
      </span>
      <span className={`max-w-full truncate ${on ? "" : "opacity-75"}`}>
        {item.short ?? item.label}
        {/* Read after the tab's name: "Clock, 7 waiting" (walkthrough, 2026-11-13). */}
        {!!badge && <span className="sr-only">, {badge} waiting</span>}
      </span>
    </>
  );
}

/** A count, such as clock-outs waiting for approval. */
function Badge({ n, className = "", quiet = false }: { n?: number; className?: string; quiet?: boolean }) {
  if (!n) return null;
  return (
    <span
      aria-hidden={quiet || undefined}
      className={`min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[10px] leading-5 font-semibold text-white ${className}`}
    >
      {n > 99 ? "99+" : n}
      {!quiet && <span className="sr-only"> waiting</span>}
    </span>
  );
}

/** The department logo when one is set, else the app name. */
/**
 * The logo, or the department's name (else "CallTime") when there's no logo.
 * `withName` also writes the name under a logo, for the sidebar and sign-in page.
 */
export function Brand({
  logoUrl,
  name = null,
  withName = false,
  className = "max-h-12",
}: {
  logoUrl: string | null;
  name?: string | null;
  withName?: boolean;
  className?: string;
}) {
  const label = name || "CallTime";
  if (!logoUrl) return <span className="font-display text-2xl font-extrabold tracking-wide uppercase">{label}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={logoUrl} alt={label} className={`w-auto max-w-full object-contain ${className}`} />;
  if (!withName || !name) return img;
  return (
    <span className="flex flex-col items-center gap-2">
      {img}
      <span className="text-sm leading-snug font-semibold">{name}</span>
    </span>
  );
}
