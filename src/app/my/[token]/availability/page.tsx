import { redirect } from "next/navigation";
import { ScheduleLinkGone, signInHref } from "@/components/schedule-link-notice";
import { features } from "@/lib/features";
import { availabilityWeek } from "@/app/availability/week-data";
import { AvailabilityBody } from "@/components/availability-page";
import { personByScheduleToken } from "@/lib/data";
import { viewer } from "@/lib/permissions";
import { today as todayFn } from "@/lib/time";

export const metadata = { title: "My Availability", robots: { index: false } };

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
  if (!person) return <ScheduleLinkGone />;
  if (!features().availability) redirect(`/my/${token}`);
  // Changes need a sign-in; the link alone only shows the schedule (security review, 2026-11-18).
  const signedInHere = (await viewer())?.id === person.id;
  if (!signedInHere) redirect(signInHref(`/my/${token}/availability`));
  const today = todayFn();
  const week = await availabilityWeek(person.id, (await searchParams).date, today);

  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">My Availability</h1>
      <p className="mt-1 mb-5 text-sm text-slate-500">
        Pick a day to add a time you can&rsquo;t work, like a class. Schedulers won&rsquo;t put you on shifts then.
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
