"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import { Brand } from "@/components/nav";
import { Avatar } from "@/components/ui";
import type { Role } from "@/db/schema";

type Me = { id: number; firstName: string; lastName: string; photoVersion: string | null; role: Role; scheduleToken: string };

/**
 * The signed-in person's photo in the top right, opening Profile, Admin
 * settings (administrators) and Sign out. On phones the department logo sits
 * top left, since there is no sidebar.
 */
export function AccountMenu({ me, logoUrl, navColor }: { me: Me | null; logoUrl: string | null; navColor: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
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

  if (pathname.startsWith("/join") || pathname.startsWith("/sign-in")) return null;
  if (pathname.startsWith("/my/") && !(me && pathname.startsWith(`/my/${me.scheduleToken}`))) return null;
  if (!me) {
    return (
      <div className="mb-2 flex justify-end">
        <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`} className="btn-secondary px-3 py-1.5 text-sm">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div ref={box} className="relative mb-2 flex items-center justify-between gap-3">
      {/* Logos are made for the tab bar's color, so on phones the logo sits on a chip of that color. */}
      <Link
        href="/"
        style={logoUrl ? { background: navColor } : undefined}
        className={`min-w-0 text-base font-semibold tracking-tight text-brand md:invisible ${logoUrl ? "rounded-lg px-2.5 py-1.5" : ""}`}
      >
        <Brand logoUrl={logoUrl} className="max-h-8" />
      </Link>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Account: ${me.firstName} ${me.lastName}`}
        className="flex items-center gap-1 rounded-full p-0.5 ring-brand/30 hover:ring-4 focus-visible:ring-4"
      >
        <Avatar person={me} size={40} />
        <svg viewBox="0 0 20 20" className={`h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} fill="currentColor" aria-hidden>
          <path d="M5 8l5 5 5-5z" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center gap-3 border-b border-slate-100 p-4">
            <Avatar person={me} size={56} />
            <p className="min-w-0 font-semibold">
              {me.lastName}, {me.firstName}
            </p>
          </div>
          <Link href="/profile" role="menuitem" className="block px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Profile
          </Link>
          {me.role === "admin" && (
            <Link href="/admin" role="menuitem" className="block border-t border-slate-100 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Admin settings
            </Link>
          )}
          <form action={signOut}>
            <button role="menuitem" className="block w-full border-t border-slate-100 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50">
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
