import Link from "next/link";
import { deleteSeasonTemplate } from "@/app/actions";
import { PageHeader } from "@/components/ui";
import { listSeasonTemplates, listShowTypesWithPositions } from "@/lib/data";
import { canManageGames, requirePage } from "@/lib/permissions";
import { SeasonTemplateForm, type TypeChoice } from "./template-form";

export const metadata = { title: "Season Templates" };

const minutes = (n: number) => (n % 60 ? `${Math.floor(n / 60) ? `${Math.floor(n / 60)} hr ` : ""}${n % 60} min` : `${n / 60} hr`);

/**
 * Schedule › Import Schedule › Season Templates (Jake, 2026-11-20): what every game of a season has in
 * common, so the season imports from a file of dates, opponents and start times, or the sport's .ics calendar.
 */
export default async function SeasonTemplatesPage() {
  const viewer = await requirePage("scheduler");
  const [templates, allTypes] = await Promise.all([listSeasonTemplates(), listShowTypesWithPositions()]);
  const types: TypeChoice[] = allTypes
    .filter((t) => canManageGames(viewer, t.id))
    .map((t) => ({ id: t.id, name: t.name, sports: t.sports.map((s) => s.name) }));
  const nameOf = (id: number | null) => allTypes.find((t) => t.id === id)?.name;
  const mine = templates.filter((t) => canManageGames(viewer, t.showTypeId));
  return (
    <div className="max-w-3xl">
      <Link href="/schedule/import" className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ Import Schedule
      </Link>
      <PageHeader
        title="Season Templates"
        subtitle="Save what every game of a season has in common. Then import the season from a list of dates, opponents and start times."
      />
      <div className="space-y-4">
        {mine.map((t) => (
          <details key={t.id} className="card p-4">
            <summary className="cursor-pointer">
              <span className="font-semibold text-slate-900">{t.name}</span>
              <span className="ml-2 text-sm text-slate-500">
                {[nameOf(t.showTypeId), nameOf(t.showTypeId2)].filter(Boolean).join(" + ")}
                {t.sport && ` · ${t.sport}`} · call {minutes(t.callBefore)} before · {minutes(t.length)} long
                {t.homeOnly && " · home games"}
              </span>
            </summary>
            <div className="mt-4 space-y-3">
              <SeasonTemplateForm template={t} types={types} />
              <form action={deleteSeasonTemplate} className="flex justify-end">
                <input type="hidden" name="id" value={t.id} />
                <button className="btn-danger btn-sm">Delete Template</button>
              </form>
            </div>
          </details>
        ))}
        <div className="card space-y-3 p-4">
          <h2 className="font-semibold text-slate-900">Add Season Template</h2>
          {types.length ? (
            <SeasonTemplateForm types={types} />
          ) : (
            <p className="text-sm text-slate-600">You don&apos;t add games for any show type, so you can&apos;t add a template.</p>
          )}
        </div>
      </div>
    </div>
  );
}
