import { ConfirmButton } from "@/components/confirm-button";
import { listShowTypesWithPositions } from "@/lib/data";
import { SPORTS } from "@/lib/matchup-sports";
import { listShiftDetailTemplates, type ShiftDetailTemplate } from "@/lib/shift-details";
import { deleteShiftDetails } from "./shift-details-actions";
import { ShiftDetailsForm } from "./shift-details-form";
import { CopyShiftDetails } from "./shift-details-copy";

// Sports without a Matchup Preview, offered as Sport choices too (Gymnastics: Jake, 2026-10-30). Any sport can be typed in.
const MORE_SPORTS = ["Gymnastics", "Equestrian", "Track & Field", "Swimming & Diving", "Golf", "Tennis", "Cross Country"];

/**
 * Admin settings › Shift Details (Jake, 2026-10-30): where to start, whether the event needs a pass, and the
 * dress code, per show type and per sport. Employees see them in the Shift Details box on their upcoming shifts.
 */
export async function ShiftDetailsSection() {
  const [types, templates] = await Promise.all([listShowTypesWithPositions(), listShiftDetailTemplates()]);
  return (
    <section id="shift-details" className="card mb-6 scroll-mt-4">
      <div className="border-b border-slate-100 p-5 pb-3">
        <h2 className="text-lg font-semibold">Shift Details</h2>
        <p className="text-sm text-slate-500">
          Where to start, whether the event needs a pass, and the dress code. Employees see these in the Shift Details box on their upcoming shifts. A
          template for one sport is used for that sport&apos;s games; anything it leaves blank comes from the show type&apos;s template.
        </p>
      </div>
      {types.length ? (
        <ul className="divide-y divide-slate-100">
          {types.map((t) => {
            const mine = templates
              .filter((x) => x.showTypeId === t.id)
              .sort((a, b) => (a.sport ? 1 : 0) - (b.sport ? 1 : 0) || a.sport.localeCompare(b.sport));
            const sports = [...new Set([...t.sports.map((s) => s.name), ...SPORTS.map((s) => s.label), ...MORE_SPORTS])].filter(
              (s) => !mine.some((x) => x.sport.toLowerCase() === s.toLowerCase()),
            );
            return (
              <li key={t.id} className="p-5">
                <h3 className="font-semibold">{t.name}</h3>
                {mine.length > 0 && (
                  <ul className="mt-2 space-y-2">
                    {mine.map((x) => (
                      <li key={x.id}>
                        <details className="rounded-lg border border-slate-200">
                          <summary className="cursor-pointer px-3 py-2 text-sm">
                            <span className="font-medium">{x.sport || `Every ${t.name} game`}</span>
                            <span className="block text-slate-500">{summary(x)}</span>
                          </summary>
                          <div className="border-t border-slate-100 p-3">
                            <ShiftDetailsForm key={x.updatedAt} showTypeId={t.id} showTypeName={t.name} sports={sports} template={x} />
                            <form action={deleteShiftDetails} className="mt-3">
                              <input type="hidden" name="id" value={x.id} />
                              <ConfirmButton
                                message={`Delete the Shift Details for ${x.sport || `every ${t.name} game`}?`}
                                className="text-sm font-medium text-red-700 hover:underline"
                              >
                                Delete
                              </ConfirmButton>
                            </form>
                          </div>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
                {mine.length > 0 && types.length > 1 && (
                  <CopyShiftDetails
                    fromId={t.id}
                    fromName={t.name}
                    others={types.filter((o) => o.id !== t.id).map((o) => ({ id: o.id, name: o.name }))}
                  />
                )}
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm font-medium text-brand">
                    + Add Shift Details{mine.some((x) => !x.sport) ? " for a Sport" : ""}
                  </summary>
                  <div className="mt-2 rounded-lg border border-slate-200 p-3">
                    <ShiftDetailsForm showTypeId={t.id} showTypeName={t.name} sports={sports} />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-5 text-sm text-slate-500">Add a show type on Staff › Show Types first.</p>
      )}
    </section>
  );
}

function summary(x: ShiftDetailTemplate) {
  const parts = [
    x.startAt && `Start: ${x.startAt.split("\n")[0]}`,
    x.pass === "yes" ? "Pass required" : x.pass === "no" ? "No pass" : "",
    x.dressCode && `Dress: ${x.dressCode.split("\n")[0]}`,
  ].filter(Boolean);
  return parts.join(" · ") || "Pass details only";
}
