import { worksAt } from "@/lib/people";
import { RenameShowType } from "./rename-show-type";
import { EditShowTypeColor } from "./edit-color";
import Link from "next/link";
import { addShowTypePosition, deleteShowType, removeShowTypePosition, setShowTypeOwnUnits, setShowTypeTraining } from "@/app/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { listPeople, listPositions, listShowTypesWithPositions, showFormats, showLevels } from "@/lib/data";
import { levelsOf } from "@/lib/show-levels";
import { LevelEditor } from "./level-editor";
import { FormatEditor } from "./format-editor";
import { showColor } from "@/lib/show-colors";
import { StaffTabs } from "../tabs";
import { AddShowType } from "./add-show-type";
import { CountField } from "./count-field";
import { requirePage } from "@/lib/permissions";
import { deleteSport } from "./sport-actions";
import { SportEditor } from "./sport-editor";

export const metadata = { title: "Show Types" };

/**
 * Show types, each opening to the positions it uses. Admins add and delete
 * show types, and add and remove positions within each one.
 */
export default async function ShowTypesPage() {
  await requirePage("admin");
  const [showTypes, positions, people, levels, formats] = await Promise.all([
    listShowTypesWithPositions(),
    listPositions(),
    listPeople(),
    showLevels(),
    showFormats(),
  ]);
  const staffIn = (typeId: number, positionId?: number) =>
    people.filter((p) => (positionId ? worksAt(p, positionId, typeId) : p.showTypeIds.includes(typeId))).length;

  return (
    <>
      <PageHeader
        sticky
        title="Staff"
        actions={<AddShowType positions={positions.map((p) => ({ id: p.id, name: p.name, defaultCount: p.defaultCount }))} />}
      />
      <StaffTabs />

      <div className="max-w-3xl space-y-3">
        <datalist id="position-names">
          {positions.map((p) => (
            <option key={p.id} value={p.name} />
          ))}
        </datalist>

        {showTypes.map((t) => {
          const color = showColor(t.color);
          return (
            <details key={t.id} className="card group overflow-hidden">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
                <svg
                  viewBox="0 0 20 20"
                  className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-90"
                  fill="currentColor"
                  aria-hidden
                >
                  <path d="M7 5l6 5-6 5z" />
                </svg>
                <span className={`h-3 w-3 shrink-0 rounded-full ${color.dot}`} />
                <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                <span className="shrink-0 text-xs text-slate-500">
                  {t.positions.length} {t.positions.length === 1 ? "position" : "positions"} · {staffIn(t.id)} staff
                </span>
              </summary>

              <div className="border-t border-slate-100">
                {t.positions.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-slate-500">No positions yet. Add the first one below.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {t.positions.map((p) => (
                      <li key={p.positionId} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap">
                        <span className={`h-4 w-4 shrink-0 rounded ${color.dot}`} aria-hidden />
                        <span className="min-w-0 flex-1 text-sm font-medium">
                          {p.positionName}
                          <Link
                            href={`/staff?show=${t.id}&position=${p.positionId}`}
                            className="block py-1 text-xs font-normal whitespace-nowrap text-slate-500 hover:text-brand hover:underline sm:ml-2 sm:inline sm:py-0"
                          >
                            {staffIn(t.id, p.positionId)} staff
                          </Link>
                        </span>
                        <CountField
                          showTypeId={t.id}
                          positionId={p.positionId}
                          count={p.count}
                          label={`${t.name}: number of ${p.positionName} per game`}
                        />
                        <form action={removeShowTypePosition}>
                          <input type="hidden" name="showTypeId" value={t.id} />
                          <input type="hidden" name="positionId" value={p.positionId} />
                          <ConfirmButton
                            message={`Remove ${p.positionName} from ${t.name}? Games already on the schedule keep their shifts.`}
                            className="rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                            aria-label={`Remove ${p.positionName} from ${t.name}`}
                          >
                            Remove
                          </ConfirmButton>
                        </form>
                      </li>
                    ))}
                  </ul>
                )}

                <form action={addShowTypePosition} className="flex flex-wrap gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-3">
                  <input type="hidden" name="showTypeId" value={t.id} />
                  <input
                    name="name"
                    required
                    maxLength={60}
                    list="position-names"
                    placeholder="Position name, e.g. Camera 3"
                    className="input min-w-0 flex-1"
                    aria-label={`New ${t.name} position`}
                  />
                  <button className="btn-secondary">Add Position</button>
                </form>

                {/* Sports (Jake, 2026-10-29): videoboard positions vary by sport; New Game asks which sport. */}
                <div className="border-t border-slate-100 px-4 py-3">
                  <p className="text-sm font-semibold">Sports</p>
                  <p className="mb-2 text-xs text-slate-500">
                    {t.sports.length
                      ? `New ${t.name} games ask which sport and start with that sport's positions.`
                      : `Add sports when ${t.name} crews differ by sport. New games then ask which sport and start with its positions.`}
                  </p>
                  {t.sports.length > 0 && (
                    <ul className="mb-2 space-y-1.5">
                      {t.sports.map((sp) => (
                        <li key={sp.id}>
                          <details className="rounded-lg border border-slate-200">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                              <span className="font-medium">{sp.name}</span>
                              <span className="text-xs text-slate-500">{sp.positions.reduce((n, p) => n + p.count, 0)} spots · Edit</span>
                            </summary>
                            <div className="space-y-3 border-t border-slate-100 p-3">
                              <SportEditor
                                showTypeId={t.id}
                                sport={{ id: sp.id, name: sp.name }}
                                start={sp.positions}
                                positions={positions.map((p) => ({ id: p.id, name: p.name }))}
                              />
                              <form action={deleteSport}>
                                <input type="hidden" name="sportId" value={sp.id} />
                                <ConfirmButton
                                  message={`Delete ${sp.name} from ${t.name}? Games already on the schedule keep their positions.`}
                                  className="rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                                >
                                  Delete Sport
                                </ConfirmButton>
                              </form>
                            </div>
                          </details>
                        </li>
                      ))}
                    </ul>
                  )}
                  <details className="rounded-lg border border-dashed border-slate-300">
                    <summary className="cursor-pointer list-none px-3 py-2 text-sm font-medium text-brand hover:bg-slate-50">+ Add Sport</summary>
                    <div className="border-t border-slate-100 p-3">
                      <SportEditor
                        key={t.sports.length}
                        showTypeId={t.id}
                        start={t.positions.map((p) => ({ positionId: p.positionId, count: p.count }))}
                        positions={positions.map((p) => ({ id: p.id, name: p.name }))}
                      />
                    </div>
                  </details>
                </div>

                {/* Show Levels (Jake, 2026-11-26): each level of a show type (linear) takes some positions away. */}
                {!t.isTraining && (
                  <div className="border-t border-slate-100 px-4 py-3">
                    <p className="mb-1 text-sm font-semibold">Show Levels</p>
                    <LevelEditor
                      key={JSON.stringify(levelsOf(levels, t.id))}
                      showTypeId={t.id}
                      showTypeName={t.name}
                      start={levelsOf(levels, t.id)}
                      positions={(() => {
                        // The show type's positions, its sports' positions, then any a level already names.
                        const ids = [
                          ...t.positions.map((p) => p.positionId),
                          ...t.sports.flatMap((sp) => sp.positions.map((p) => p.positionId)),
                          ...(levelsOf(levels, t.id)?.levels.flat() ?? []),
                        ];
                        return positions.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, name: p.name }));
                      })()}
                    />
                  </div>
                )}

                {/* Show Formats (Jake, 2026-11-26): smaller named crews, e.g. PCR-C on digital baseball and softball. */}
                {!t.isTraining && (
                  <div className="border-t border-slate-100 px-4 py-3">
                    <p className="mb-1 text-sm font-semibold">Show Formats</p>
                    <FormatEditor
                      key={JSON.stringify(formats[t.id] ?? [])}
                      showTypeId={t.id}
                      showTypeName={t.name}
                      start={formats[t.id] ?? []}
                      sports={t.sports.map((sp) => sp.name)}
                      positions={positions.map((p) => ({ id: p.id, name: p.name }))}
                    />
                  </div>
                )}

                <form
                  action={setShowTypeOwnUnits}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-sm"
                >
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="ownUnits" value={t.ownUnits ? "0" : "1"} />
                  <span className="text-slate-600">
                    {t.ownUnits
                      ? `Pay Period gives ${t.name} its own Unit and Adjusted Unit columns, kept out of the total.`
                      : `Pay Period counts ${t.name} with the rest of the pay.`}
                  </span>
                  <button className="btn-secondary btn-sm">{t.ownUnits ? "Count With the Rest" : "Give It Its Own Units"}</button>
                </form>

                <form
                  action={setShowTypeTraining}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-sm"
                >
                  <input type="hidden" name="id" value={t.id} />
                  <input type="hidden" name="isTraining" value={t.isTraining ? "0" : "1"} />
                  <span className="text-slate-600">
                    {t.isTraining
                      ? `${t.name} is a training: New Game asks for a start and end time instead of a game, it can repeat weekly, and it's on the Trainings report.`
                      : `${t.name} is for games.`}
                  </span>
                  <button className="btn-secondary btn-sm">{t.isTraining ? "Make It for Games" : "Make It a Training"}</button>
                </form>

                <EditShowTypeColor id={t.id} color={t.color} />
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2">
                  <RenameShowType id={t.id} name={t.name} />
                  <form action={deleteShowType}>
                    <input type="hidden" name="id" value={t.id} />
                    <ConfirmButton
                      message={`Delete the show type "${t.name}"? Its games stay on the schedule without a show type, and staff lose this show type.`}
                      className="rounded-md px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      Delete show type
                    </ConfirmButton>
                  </form>
                </div>
              </div>
            </details>
          );
        })}

        <p className="text-xs text-slate-500">
          The number next to each position is how many a new game of that show type starts with. Approve staff for show types and positions on their
          profile.
        </p>
      </div>
    </>
  );
}
