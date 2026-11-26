import Link from "next/link";
import { ROLE_LABEL, type Viewer } from "@/lib/permissions";

/**
 * See What They See (Jake, 2026-11-26): a clearly marked, read-only copy of someone's Dashboard for an
 * administrator. `inert` keeps every button, link and field inside from being clicked, focused or typed in,
 * and the page still runs as the administrator, so nothing can be done as the person.
 */
export function SeeWhatTheySee({ person, children }: { person: Viewer; children: React.ReactNode }) {
  return (
    <>
      <div
        role="status"
        className="sticky top-0 z-30 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm text-amber-950 shadow-sm"
      >
        <p>
          <span className="font-semibold">Seeing what {person.name} sees</span> ({person.roleName ?? ROLE_LABEL[person.role]}). This is their
          Dashboard as it looks to them right now. It&rsquo;s read-only: nothing here can be clicked, and your visit is logged.
        </p>
        <Link href={`/staff/${person.id}`} className="btn-primary shrink-0">
          Exit
        </Link>
      </div>
      <div
        inert
        aria-label={`${person.name}'s Dashboard, read-only`}
        className="pointer-events-none rounded-xl ring-2 ring-amber-300 ring-offset-4 select-none"
      >
        {children}
      </div>
    </>
  );
}
