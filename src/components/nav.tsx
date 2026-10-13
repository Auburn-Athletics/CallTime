"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Dashboard", short: "Home", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/schedule", label: "Schedule", icon: "M4 6h16M4 6v14h16V6M8 3v6M16 3v6M4 11h16" },
  { href: "/time-clock", label: "Time Clock", short: "Clock", icon: "M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18" },
  { href: "/leave", label: "Leave", icon: "M4 20h16M6 16l4-10 4 10M8.5 11h5M17 4l3 3-3 3" },
  { href: "/availability", label: "Availability", short: "Avail.", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4" },
  { href: "/staff", label: "Staff", icon: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6M20 19v-1a3 3 0 00-2-2.8M4 19v-1a3 3 0 012-2.8" },
  { href: "/payroll", label: "Payroll", icon: "M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" },
  { href: "/reports", label: "Reports", icon: "M5 20V10M12 20V4M19 20v-7" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function Nav() {
  const pathname = usePathname();
  // New hires filling in their profile don't see the scheduler's navigation.
  if (pathname.startsWith("/join") || pathname.startsWith("/my/") || pathname.startsWith("/sign-in")) return null;
  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href) || (href === "/schedule" && pathname.startsWith("/events"));

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col bg-brand px-3 py-6 text-white md:flex">
        <Link href="/" className="mb-8 px-3 text-lg font-semibold tracking-tight">
          Crew Scheduler
        </Link>
        <nav className="flex flex-col gap-1">
          {ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                active(item.href) ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon d={item.icon} />
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>

      {/* Phone bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[10px] leading-tight font-medium ${
              active(item.href) ? "text-brand" : "text-slate-500"
            }`}
          >
            <Icon d={item.icon} />
            <span className="max-w-full truncate">{"short" in item ? item.short : item.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
