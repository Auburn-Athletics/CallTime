import { count } from "drizzle-orm";
import { deletePosition } from "@/app/actions";
import { getDb } from "@/db";
import { shifts } from "@/db/schema";
import { ConfirmButton } from "@/components/confirm-button";
import { PageHeader } from "@/components/ui";
import { listPeople, listPositions, listShowTypesWithPositions } from "@/lib/data";
import { positionRatesLabel, ratesOf } from "@/lib/pay";
import { RateChips } from "@/components/help-tip";
import { requirePage } from "@/lib/permissions";
import { showColor } from "@/lib/show-colors";
import { StaffTabs } from "../tabs";
import { AddPosition } from "./add-position";
import { EditPosition } from "./edit-position";

export const metadata = { title: "Positions" };

/** Every position the department uses, the show types that use it, and how many staff can work it. */
export default async function PositionsPage() {
  await requirePage("admin");
  const db = await getDb();
  const [positions, showTypes, people, usage] = await Promise.all([
    listPositions(),
    listShowTypesWithPositions(),
    listPeople(),
    db.select({ positionId: shifts.positionId, n: count() }).from(shifts).groupBy(shifts.positionId),
  ]);
  const shiftCount = new Map(usage.map((u) => [u.positionId, Number(u.n)]));

  return (
    <>
      <PageHeader sticky title="Staff" actions={<AddPosition showTypes={showTypes.map((t) => ({ id: t.id, name: t.name }))} />} />
      <StaffTabs />

      <div className="max-w-3xl">
        {positions.length === 0 ? (
          <p className="card px-4 py-6 text-center text-sm text-slate-500">No positions yet. Use Add position to create the first one.</p>
        ) : (
          <ul className="card divide-y divide-slate-100">
            {positions.map((p) => {
              const usedIn = showTypes.filter((t) => t.positions.some((tp) => tp.positionId === p.id));
              const staff = people.filter((x) => x.positionIds.includes(p.id)).length;
              const used = shiftCount.get(p.id) ?? 0;
              return (
                <li key={p.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap">
                  <div className="min-w-0 flex-1">
                    <EditPosition
                      id={p.id}
                      name={p.name}
                      rates={ratesOf(p)}
                      staff={staff}
                      hourlyOnly={p.hourlyOnly}
                      tesCents={p.tesRateCents}
                      defaultCount={p.defaultCount ?? 1}
                      someGames={p.someGames}
                      showTypes={showTypes.map((t) => ({ id: t.id, name: t.name }))}
                      uses={usedIn.map((t) => ({ showTypeId: t.id, count: t.positions.find((tp) => tp.positionId === p.id)?.count ?? 1 }))}
                    />
                    <p className="mt-0.5 text-xs text-slate-600 time">
                      <RateChips label={positionRatesLabel(p)} />
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                      {usedIn.length ? (
                        usedIn.map((t) => (
                          <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">
                            <span className={`h-2 w-2 rounded-full ${showColor(t.color).dot}`} aria-hidden />
                            {t.name}
                          </span>
                        ))
                      ) : (
                        <span>Not in any show type</span>
                      )}
                    </div>
                  </div>
                  <div className="flex min-w-0 items-center gap-3 text-xs text-slate-500 sm:shrink-0">
                    <span>{staff} staff</span>
                    {used ? (
                      <span title="Positions already on the schedule can't be deleted">On {used} shifts</span>
                    ) : (
                      <form action={deletePosition}>
                        <input type="hidden" name="id" value={p.id} />
                        <ConfirmButton
                          message={`Delete the position "${p.name}"? It comes off every show type, and staff lose their approval for it.`}
                          className="rounded-md px-2 py-1 font-medium text-red-700 hover:bg-red-50"
                          aria-label={`Delete ${p.name}`}
                        >
                          Delete
                        </ConfirmButton>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Each show type pays one of these rates, picked on Payroll › Pay Rates. Hourly-only positions, like Office Hours, pay their student or TES
          hourly rate on every show type. Set how many of each position a game needs on the Show Types tab. Approve staff for positions on their
          profile.
        </p>
      </div>
    </>
  );
}
