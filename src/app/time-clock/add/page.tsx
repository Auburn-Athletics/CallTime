import { worksAt } from "@/lib/people";
import { listPeople, listPositions, listShowTypesWithPositions } from "@/lib/data";
import { today } from "@/lib/time";
import { AddClockTimeForm, type AddPerson } from "./add-form";
import { requirePage } from "@/lib/permissions";

export const metadata = { title: "Add clock time" };

export default async function AddClockTimePage() {
  await requirePage("scheduler");
  const [people, showTypes, positions] = await Promise.all([listPeople(), listShowTypesWithPositions(), listPositions()]);
  const positionName = new Map(positions.map((p) => [p.id, p.name]));
  // Each person's approved show types, each with the positions they are qualified for in it.
  const options: AddPerson[] = people.map((p) => ({
    id: p.id,
    name: `${p.lastName}, ${p.firstName}`,
    showTypes: showTypes
      .filter((t) => p.showTypeIds.includes(t.id))
      .map((t) => {
        const ids = t.positions.length ? t.positions.map((x) => x.positionId) : positions.map((x) => x.id);
        return {
          id: t.id,
          name: t.name,
          positions: ids.filter((id) => worksAt(p, id, t.id)).map((id) => ({ id, name: positionName.get(id) ?? "" })),
        };
      }),
  }));
  return (
    <>
      <p className="mb-4 max-w-2xl text-sm text-slate-600">
        For someone who forgot to clock in. Pick the employee, when they started and finished, and what they worked.
      </p>
      <AddClockTimeForm people={options} today={today()} />
    </>
  );
}
