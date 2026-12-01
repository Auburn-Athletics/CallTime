import { redirect } from "next/navigation";
import { AvailabilityBody } from "@/components/availability-page";
import { Empty, PageHeader } from "@/components/ui";
import { listPeople } from "@/lib/data";
import { features } from "@/lib/features";
import { viewer } from "@/lib/permissions";
import { today as todayFn } from "@/lib/time";
import { PersonPicker } from "./person-picker";
import { TeamAvailability } from "./team-view";
import { availabilityWeek, teamAvailabilityWeek } from "./week-data";

export const metadata = { title: "Availability" };

/**
 * Availability: pick an employee, then tap a day in the week to add a time
 * they aren't available, repeating on chosen weekdays if needed. Pick two or
 * more (schedulers and administrators, Jake 2026-10-19) to see when the most of them are free.
 */
export default async function AvailabilityPage({ searchParams }: { searchParams: Promise<{ person?: string; people?: string; date?: string }> }) {
  const v = await viewer();
  if (!v) redirect("/sign-in");
  // The department can turn the Availability tab off (Admin settings › Scheduling, Jake 2026-10-21).
  if (!features().availability) redirect("/");
  if (v.role === "employee") redirect("/my/availability");
  const search = await searchParams;
  const today = todayFn();
  const roster = await listPeople();
  const people = roster.map((p) => ({ id: p.id, name: p.name }));
  const known = new Set(people.map((p) => p.id));
  const many = [...new Set((search.people ?? "").split(",").map(Number))].filter((id) => known.has(id));
  const personId = many.length === 1 ? many[0] : people.find((p) => p.id === Number(search.person))?.id;
  const group = many.length > 1 ? many : null;
  // All employees is what the tab opens to (Jake, 2026-11-03), for Full-Time Staff too (Dec 1 list), who use the heat map to
  // find times for trainings and equipment set-ups. Nobody is checked in the search box then, so typing a name and
  // picking it switches to that person.
  const all = !personId && !group;
  const [week, team] = await Promise.all([
    personId && !group ? availabilityWeek(personId, search.date, today) : null,
    all || group ? teamAvailabilityWeek(search.date, today, group ?? undefined, roster) : null,
  ]);
  const date = week?.days[0] ?? team?.days[0] ?? search.date ?? today;

  return (
    <>
      <PageHeader title="Availability" subtitle="Times people can't work. The schedule won't offer them shifts then." />
      <div className="mb-5">
        <PersonPicker people={people} selected={group ?? (personId ? [personId] : [])} date={date} />
      </div>
      {team ? (
        <TeamAvailability team={team} today={today} query={group ? `people=${group.join(",")}` : undefined} picked={!!group} />
      ) : week?.person ? (
        <AvailabilityBody
          base="/availability"
          query={`person=${personId}`}
          today={today}
          person={{ id: week.person.id, name: week.person.name }}
          week={week}
        />
      ) : (
        <Empty>Search for an employee to see and set their availability. Pick two or more to see when the most of them are free.</Empty>
      )}
    </>
  );
}
