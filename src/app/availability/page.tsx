import { redirect } from "next/navigation";
import { AvailabilityBody } from "@/components/availability-page";
import { Empty, PageHeader } from "@/components/ui";
import { listPeople } from "@/lib/data";
import { isAdmin, viewer } from "@/lib/permissions";
import { today as todayFn } from "@/lib/time";
import { PersonPicker } from "./person-picker";
import { TeamAvailability } from "./team-view";
import { availabilityWeek, teamAvailabilityWeek } from "./week-data";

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
  const admin = isAdmin(v);
  // All employees: administrators only.
  const all = admin && search.person === "all";
  const personId = people.find((p) => p.id === Number(search.person))?.id;
  const [week, team] = await Promise.all([
    personId ? availabilityWeek(personId, search.date, today) : null,
    all ? teamAvailabilityWeek(search.date, today) : null,
  ]);
  const date = week?.days[0] ?? team?.days[0] ?? search.date ?? today;

  return (
    <>
      <PageHeader title="Availability" subtitle="Times people can't work. The schedule won't offer them shifts then." />
      <div className="mb-5">
        <PersonPicker people={people} value={all ? "all" : personId} date={date} allowAll={admin} />
      </div>
      {team ? (
        <TeamAvailability team={team} today={today} />
      ) : week?.person ? (
        <AvailabilityBody
          base="/availability"
          query={`person=${personId}`}
          date={date}
          today={today}
          person={{ id: week.person.id, name: week.person.name }}
          week={week}
        />
      ) : (
        <Empty>
          {admin
            ? "Pick an employee to see and set their availability, or All employees to see when the most people are free."
            : "Pick an employee to see and set their availability."}
        </Empty>
      )}
    </>
  );
}
