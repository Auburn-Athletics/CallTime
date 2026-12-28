import { and, asc } from "drizzle-orm";
import { getDb } from "@/db";
import { positions } from "@/db/schema";
import { ConfirmButton } from "@/components/confirm-button";
import { inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { listChecklists } from "@/lib/checklists";
import { formatShortDay } from "@/lib/time";
import { deleteChecklist } from "./checklist-actions";
import { ChecklistUpload } from "./checklist-upload";
import { FeatureHeader } from "./toggle";

const VARIANT = { any: "Linear and digital", linear: "Linear only", digital: "Digital only" } as const;

/**
 * Admin settings › Position Checklists (Jake, 2026-12-08): the checklist each position shows on its shifts. Off until
 * an administrator turns it on, so other schools and the demo never see it.
 */
export async function ChecklistsSection() {
  const on = features().checklists;
  const db = await getDb();
  const [list, rows] = on
    ? await Promise.all([
        listChecklists(),
        db
          .select({ id: positions.id, name: positions.name })
          .from(positions)
          .where(and(await inDepartment(positions.departmentId)))
          .orderBy(asc(positions.sortOrder), asc(positions.name)),
      ])
    : [[], []];
  const name = new Map(rows.map((p) => [p.id, p.name]));
  return (
    <section id="checklists" className="card mb-6 scroll-mt-4">
      <div className="border-b border-slate-100 p-4 sm:p-6 pb-3">
        <FeatureHeader feature="checklists" on={on} title="Position Checklists">
          {on
            ? "Everyone scheduled on a position sees its checklist on their shift and can tick items off as they go. Each game starts fresh."
            : "Turn this on to give each position a checklist on its shifts. Upload a PDF or Word file for each position."}
        </FeatureHeader>
      </div>
      {on && (
        <div className="space-y-6 p-4 sm:p-6">
          <div>
            <h3 className="font-semibold">Saved Checklists</h3>
            {list.length ? (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {list
                  .sort((a, b) => (name.get(a.positionId) ?? "").localeCompare(name.get(b.positionId) ?? "") || a.variant.localeCompare(b.variant))
                  .map((c) => (
                    <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium">
                          {name.get(c.positionId) ?? "A position"} <span className="font-normal text-slate-500">· {VARIANT[c.variant]}</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {c.title} · {c.sections.reduce((n, s) => n + s.items.filter((i) => i.check).length, 0)} lines · from{" "}
                          {c.sourceName || "an upload"}, {formatShortDay(c.updatedAt)}
                        </p>
                      </div>
                      <form action={deleteChecklist}>
                        <input type="hidden" name="id" value={c.id} />
                        <ConfirmButton
                          message={`Remove the ${name.get(c.positionId) ?? ""} checklist? People on that position stop seeing it.`}
                          className="btn-danger btn-sm"
                        >
                          Remove
                        </ConfirmButton>
                      </form>
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-slate-500">None yet. Upload your checklists below.</p>
            )}
          </div>
          <div>
            <h3 className="font-semibold">Upload or Replace</h3>
            <p className="mb-3 text-sm text-slate-500">
              PDF is best; Word works too. You can choose several files at once. To change a checklist, upload the new file for the same position and
              show type. You&apos;ll see what was read before anything is saved.
            </p>
            <ChecklistUpload positions={rows} existing={list.map((c) => ({ positionId: c.positionId, variant: c.variant }))} />
          </div>
        </div>
      )}
    </section>
  );
}
