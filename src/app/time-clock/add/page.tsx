import { worksAt } from "@/lib/people";
import { listEvents, listPeople, listPositions, listShowTypesWithPositions } from "@/lib/data";
import { addDays, today } from "@/lib/time";
import { AddClockTimeForm, type AddPerson, type ScheduledShift } from "./add-form";
import { requirePagePower } from "@/lib/permissions";

export const metadata = { title: "Add Clock Time" };

/** How far back and ahead the employee list knows who was scheduled. */
const BACK_DAYS = 45;
const AHEAD_DAYS = 14;

export default async function AddClockTimePage() {
  await requirePagePower("timeClock");
  const day = today();
  const [people, showTypes, positions, events] = await Promise.all([
    listPeople(),
    listShowTypesWithPositions(),
    listPositions(),
    listEvents(addDays(day, -BACK_DAYS), addDays(day, AHEAD_DAYS)),
  ]);
  const positionName = new Map(positions.map((p) => [p.id, p.name]));
  // Every show type can be picked (Jake, 2026-11-03), each with all its positions; the ones this person is
  // qualified for come first.
  const options: AddPerson[] = people.map((p) => ({
    id: p.id,
    name: `${p.lastName}, ${p.firstName}`,
    showTypes: showTypes.map((t) => {
      const ids = t.positions.length ? t.positions.map((x) => x.positionId) : positions.map((x) => x.id);
      return {
        id: t.id,
        name: t.name,
        approved: p.showTypeIds.includes(t.id),
        positions: ids.map((id) => ({ id, name: positionName.get(id) ?? "", qualified: worksAt(p, id, t.id) })),
      };
    }),
  }));
  // Who was scheduled on each day, so the people working the picked date sit at the top of the list.
  const scheduled: ScheduledShift[] = events.flatMap((e) =>
    e.shifts
      .filter((s) => s.personId && s.status !== "declined" && s.status !== "open")
      .map((s) => ({
        personId: s.personId!,
        day: s.startsAt.slice(0, 10),
        showTypeId: e.showTypeId,
        positionId: s.positionId,
        label: `${e.title}, ${s.positionName}`,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
      })),
  );
  return (
    <>
      <p className="mb-4 max-w-2xl text-sm text-slate-600">
        For someone who forgot to clock in. Pick the employee, then the shift they worked, and the date, times, show type and position fill in. Change
        any of them before you add it.
      </p>
      <AddClockTimeForm people={options} scheduled={scheduled} today={day} />
    </>
  );
}
