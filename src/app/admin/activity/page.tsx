import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { PageHeader } from "@/components/ui";
import { listAudit } from "@/lib/audit";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Activity" };

const PAGE = 100;

/**
 * Administrators: who changed what, newest first. Crew changes, publishing,
 * releases and pickups, time sheet edits and approvals, staff, pay rates,
 * leave and permissions. Searchable by name or words in the change.
 */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ q?: string; before?: string }> }) {
  await requirePage("admin");
  const { q = "", before } = await searchParams;
  const entries = await listAudit({ q: q.trim() || undefined, before: Number(before) || undefined, limit: PAGE });
  const older = entries.length === PAGE ? entries[entries.length - 1].id : null;
  const query = (extra: Record<string, string>) => `?${new URLSearchParams({ ...(q ? { q } : {}), ...extra })}`;

  return (
    <>
      <Link href="/admin?section=activity" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Admin settings
      </Link>
      <PageHeader title="Activity" subtitle="Who changed what: crews, publishing, releases and pickups, time sheets, staff, pay rates and leave." />
      <form className="mb-4 flex max-w-md gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Search a name, game or change" className="input" aria-label="Search activity" />
        <button className="btn-secondary">Search</button>
      </form>
      <section className="card">
        <ActivityList
          byDay
          allOpen={!!q}
          entries={entries}
          empty={q ? `Nothing matches "${q}".` : "Nothing yet. Changes show here as people make them."}
        />
      </section>
      <div className="mt-4 flex gap-4 text-sm">
        {before && (
          <Link href={query({})} className="font-medium text-brand hover:underline">
            Newest
          </Link>
        )}
        {older && (
          <Link href={query({ before: String(older) })} className="font-medium text-brand hover:underline">
            Older ›
          </Link>
        )}
      </div>
    </>
  );
}
