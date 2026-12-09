// The links between the sections of one Admin settings group (split from page.tsx, security review 2026-11-18).

import Link from "next/link";
import { ADMIN_GROUPS, type AdminGroup } from "@/lib/admin-groups";

export const SECTIONS = [
  { id: "customization", label: "Customization" },
  { id: "scheduling", label: "Scheduling" },
  { id: "time", label: "Time and Language" },
  { id: "notifications", label: "Notifications" },
  { id: "sign-in", label: "Sign-In" },
  { id: "integration", label: "Integration" },
  { id: "shift-details", label: "Shift Details" },
  { id: "checklists", label: "Position Checklists" },
  { id: "achievements", label: "Achievements" },
  { id: "activity", label: "Activity" },
  { id: "data", label: "Your Data" },
  { id: "setup", label: "Setup" },
] as const;
export type Section = (typeof SECTIONS)[number]["id"];

/**
 * The buttons inside a section (Jake, 2026-11-02): on the section's main page, one button per group;
 * inside a group, its name and a way back.
 */
export function GroupNav({ section, group }: { section: string; group: AdminGroup | null }) {
  const label = SECTIONS.find((s) => s.id === section)?.label ?? "";
  if (group)
    return (
      <div className="mb-4">
        <Link href={`/admin?section=${section}`} className="text-sm text-brand hover:underline">
          ‹ Back to {label}
        </Link>
        {/* A group with one card repeats that card's heading, so its name is plain text there (a screen reader hears it once). */}
        {group.cards.length === 1 ? (
          <p className="mt-1 text-xl font-semibold">{group.label}</p>
        ) : (
          <h2 className="mt-1 text-xl font-semibold">{group.label}</h2>
        )}
      </div>
    );
  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-2">
      {ADMIN_GROUPS[section].map((g) => (
        <Link key={g.id} href={`/admin?section=${section}&group=${g.id}`} className="card block p-4 hover:border-brand hover:shadow-md">
          <span className="flex items-center justify-between gap-2 font-semibold text-brand">
            {g.label}
            <span aria-hidden>›</span>
          </span>
          <span className="mt-1 block text-sm text-slate-500">{g.about}</span>
        </Link>
      ))}
    </div>
  );
}
