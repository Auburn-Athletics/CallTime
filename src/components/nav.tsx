"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/db/schema";
import type { Branding } from "@/lib/settings";

type Item = { href: string; label: string; short?: string; icon: string; min: Role };

const ITEMS: Item[] = [
  { href: "/", label: "Dashboard", short: "Home", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10", min: "scheduler" },
  { href: "/schedule", label: "Schedule", icon: "M4 6h16M4 6v14h16V6M8 3v6M16 3v6M4 11h16", min: "scheduler" },
  { href: "/time-clock", label: "Time Clock", short: "Clock", icon: "M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18", min: "admin" },
  { href: "/leave", label: "Leave", icon: "M4 20h16M6 16l4-10 4 10M8.5 11h5M17 4l3 3-3 3", min: "scheduler" },
  { href: "/availability", label: "Availability", short: "Avail.", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4", min: "scheduler" },
  {
    href: "/staff",
    label: "Staff",
    icon: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6M20 19v-1a3 3 0 00-2-2.8M4 19v-1a3 3 0 012-2.8",
    min: "scheduler",
  },
  {
    href: "/payroll",
    label: "Payroll",
    icon: "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3",
    min: "admin",
  },
  { href: "/reports", label: "Reports", icon: "M5 20V10M12 20V4M19 20v-7", min: "admin" },
];

const RANK: Record<Role, number> = { employee: 0, scheduler: 1, admin: 2 };

// Employees get their own schedule and availability (their My schedule link).
const employeeItems = (token: string): Item[] => [
  { ...ITEMS[0], min: "employee" },
  { href: `/my/${token}`, label: "My schedule", short: "Schedule", icon: ITEMS[1].icon, min: "employee" },
  { href: `/my/${token}/availability`, label: "Availability", short: "Avail.", icon: ITEMS[4].icon, min: "employee" },
];

export type NavViewer = { role: Role; scheduleToken: string } | null;

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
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

/** The tab bars: a sidebar on desktop, a bottom bar on phones, in the department's color (Admin settings). */
export function Nav({ me, branding, badges = {} }: { me: NavViewer; branding: Branding; badges?: Record<string, number> }) {
  const pathname = usePathname();
  // Signed-out pages (sign-in, new-hire sign-up, a crew link opened without signing in) have no tabs.
  if (!me || pathname.startsWith("/join") || pathname.startsWith("/sign-in")) return null;
  if (pathname.startsWith("/my/") && !pathname.startsWith(`/my/${me.scheduleToken}`)) return null;
  const items = me.role === "employee" ? employeeItems(me.scheduleToken) : ITEMS.filter((i) => RANK[me.role] >= RANK[i.min]);
  const active = (href: string) =>
    href === "/" || href === `/my/${me.scheduleToken}`
      ? pathname === href
      : pathname.startsWith(href) || (href === "/schedule" && pathname.startsWith("/events"));
  const colors = { background: branding.navColor, color: branding.navText };

  return (
    <>
      {/* Desktop sidebar */}
      <aside style={colors} className="hidden w-56 shrink-0 flex-col px-3 py-6 md:flex print:hidden">
        <Link href={items[0].href} className="mb-8 flex justify-center px-3 text-center text-lg font-semibold tracking-tight">
          <Brand logoUrl={branding.logoUrl} />
        </Link>
        <nav className="flex flex-col gap-1">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-item flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active(item.href) ? "nav-item-active" : "opacity-75 hover:opacity-100"}`}
            >
              <Icon d={item.icon} />
              {item.label}
              <Badge n={badges[item.href]} className="ml-auto" />
            </Link>
          ))}
        </nav>
      </aside>

      {/* Phone bottom tab bar */}
      <nav
        style={colors}
        className="fixed inset-x-0 bottom-0 z-20 flex border-t border-black/10 pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[10px] leading-tight font-medium ${active(item.href) ? "nav-item-active" : "opacity-70"}`}
          >
            <span className="relative">
              <Icon d={item.icon} />
              <Badge n={badges[item.href]} className="absolute -top-1.5 left-3" />
            </span>
            <span className="max-w-full truncate">{item.short ?? item.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

/** A count, such as clock-outs waiting for approval. */
function Badge({ n, className = "" }: { n?: number; className?: string }) {
  if (!n) return null;
  return (
    <span
      className={`min-w-5 rounded-full bg-red-600 px-1.5 text-center text-[10px] leading-5 font-semibold text-white ${className}`}
      aria-label={`${n} waiting`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

/** The department logo when one is set, else the app name. */
export function Brand({ logoUrl, className = "max-h-12" }: { logoUrl: string | null; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return logoUrl ? <img src={logoUrl} alt="Crew Scheduler" className={`w-auto max-w-full object-contain ${className}`} /> : <>Crew Scheduler</>;
}
