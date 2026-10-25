import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { listErrors } from "@/lib/errors";
import { requirePage } from "@/lib/permissions";
import { formatDay, formatTime } from "@/lib/time";

export const metadata = { title: "Errors" };

const PAGE = 100;

/**
 * Administrators: errors on the server and in people's browsers from the last 30 days,
 * newest first (2026-10-25). Jake also gets an email when they happen (src/lib/errors.ts).
 */
export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  await requirePage("admin");
  const { before } = await searchParams;
  const entries = await listErrors({ before: Number(before) || undefined, limit: PAGE });
  const older = entries.length === PAGE ? entries[entries.length - 1].id : null;
  return (
    <>
      <Link href="/admin?section=activity" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Admin settings
      </Link>
      <PageHeader title="Errors" subtitle="What went wrong in CallTime in the last 30 days, on the server or in someone's browser." />
      <section className="card">
        {entries.length === 0 ? (
          <p className="px-4 py-3 text-sm text-slate-500">No errors. When something goes wrong it shows here.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-3 gap-y-0.5 px-4 py-2.5">
                <span className="w-full shrink-0 text-xs text-slate-500 tabular-nums sm:w-36">
                  {formatDay(e.at)} {formatTime(e.at)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{e.source === "browser" ? "Browser" : "Server"}</span>
                  {e.path && <span className="text-slate-500"> · {e.path}</span>}
                  {e.personName && <span className="text-slate-500"> · {e.personName}</span>}
                  <span className="block break-words text-slate-700">{e.message}</span>
                  {e.digest && <span className="block text-xs text-slate-500">Error code {e.digest}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="mt-4 flex gap-4 text-sm">
        {before && (
          <Link href="/admin/errors" className="font-medium text-brand hover:underline">
            Newest
          </Link>
        )}
        {older && (
          <Link href={`/admin/errors?before=${older}`} className="font-medium text-brand hover:underline">
            Older ›
          </Link>
        )}
      </div>
    </>
  );
}
