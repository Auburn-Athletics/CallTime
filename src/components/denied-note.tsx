"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

const WHO: Record<string, string> = { admin: "administrators", scheduler: "full-time staff and administrators" };

/**
 * After a page someone can't open sent them to the Dashboard (src/lib/permissions.ts), says why instead of
 * leaving them wondering if the link is broken (walkthrough, 2026-11-13).
 */
export function DeniedNote() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const who = WHO[params.get("denied") ?? ""];
  if (path !== "/" || !who) return null;
  return (
    <p
      role="status"
      className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200"
    >
      <span>That page is only for {who}, so you&rsquo;re on your Dashboard instead.</span>
      <button type="button" className="shrink-0 font-medium hover:underline" onClick={() => router.replace("/")}>
        OK
      </button>
    </p>
  );
}
