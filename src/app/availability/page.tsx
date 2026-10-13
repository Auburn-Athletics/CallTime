import { redirect } from "next/navigation";
import { AvailabilityBody } from "@/components/availability-page";
import { Empty, PageHeader } from "@/components/ui";
import { listPeople } from "@/lib/data";
import { viewer } from "@/lib/permissions";
import { today as todayFn } from "@/lib/time";
import { PersonPicker } from "./person-picker";
import { availabilityWeek } from "./week-data";

export const metadata = { title: "Availability" };

/**
 * Availability: pick an employee, then tap a day in the week to add a time
 * they aren't available, repeating on chosen weekdays if needed.
 */
export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ person?: string; date?: string }> }) {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  if (v.role === "employee") redirect(`/my/${v.scheduleToken}/availability`);
  const search = await searchParams;
  const today = todayFn();
  const people = (await listPeople()).map((p) => ({ id: p.id, name: p.name }));
  const personId = people.find((p) => p.id === Number(search.person))?.id;
  const week = personId ? await availabilityWeek(personId, search.date, today) : null;
  const date = week?.days[0] ?? search.date ?? today;

  return (
    <>
      <PageHeader title="Availability" subtitle="Times people can't work. The schedule won't offer them shifts then." />
      <div className="mb-5">
        <PersonPicker people={people} value={personId} date={date} />
      </div>
      {week?.person ? (
        <AvailabilityBody
          base="/availability"
          query={`person=${personId}`}
          date={date}
          today={today}
          person={{ id: week.person.id, name: week.person.name }}
          week={week}
        />
      ) : (
        <Empty>Pick an employee to see and set their availability.</Empty>
      )}
    </>
  );
}
