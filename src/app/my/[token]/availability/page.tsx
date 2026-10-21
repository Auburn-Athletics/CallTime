import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { features } from "@/lib/features";
import { availabilityWeek } from "@/app/availability/week-data";
import { AvailabilityBody } from "@/components/availability-page";
import { personByScheduleToken } from "@/lib/data";
import { today as todayFn } from "@/lib/time";

export const metadata = { title: "My availability", robots: { index: false } };

/** A crew member setting the times they can't work, from their private link. */
export default async function MyAvailabilityPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person) notFound();
  if (!features().availability) redirect(`/my/${token}`);
  const today = todayFn();
  const week = await availabilityWeek(person.id, (await searchParams).date, today);

  return (
    <div className="mx-auto max-w-6xl">
      <Link href={`/my/${token}`} className="mb-3 inline-block text-sm text-brand hover:underline">
        ‹ My schedule
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">My availability</h1>
      <p className="mb-5 text-sm text-slate-500">
        Tap a day to add a time you can&rsquo;t work, like a class. Schedulers won&rsquo;t put you on shifts then.
      </p>
      <AvailabilityBody
        base={`/my/${token}/availability`}
        query=""
        date={week.days[0]}
        today={today}
        person={{ id: person.id, name: person.name }}
        token={token}
        week={week}
      />
    </div>
  );
}
