import Link from "next/link";
import { coverage, listEvents, listShowTypes, punchesBetween } from "@/lib/data";
import type { Viewer } from "@/lib/permissions";
import { isTrainingType } from "@/lib/positions";
import { addDays, formatShortDay, formatTime, nowLocal } from "@/lib/time";
import { SectionTitle } from "./ui";

/**
 * Your Trainings at the top of a full-time staff member's Dashboard (walkthrough, Dec 7, Jake): the trainings they
 * oversee in the next two weeks with what's still unpublished, and the last two weeks' with who came.
 */
export async function MyTrainings({ viewer, day }: { viewer: Viewer; day: string }) {
  if (viewer.role !== "scheduler" || !viewer.showTypeIds.size) return null;
  const [events, types, punches] = await Promise.all([
    listEvents(addDays(day, -14), addDays(day, 15)),
    listShowTypes(),
    punchesBetween(addDays(day, -14), addDays(day, 1)),
  ]);
  const mine = new Set(types.filter((t) => isTrainingType(t) && viewer.showTypeIds.has(t.id)).map((t) => t.id));
  const trainings = events.filter((e) => e.showTypeId != null && mine.has(e.showTypeId));
  if (!trainings.length) return null;
  const now = nowLocal();
  const came = new Set(punches.map((p) => p.shiftId).filter((id): id is number => id != null));
  const upcoming = trainings.filter((e) => e.endsAt > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const past = trainings.filter((e) => e.endsAt <= now).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return (
    <section className="mb-6" aria-labelledby="my-trainings">
      <div className="mb-3 flex items-center justify-between">
        <SectionTitle icon="calendar" id="my-trainings">
          Your Trainings
        </SectionTitle>
        <Link href="/schedule" className="text-sm font-medium text-brand hover:underline">
          Schedule ›
        </Link>
      </div>
      <ul className="card divide-y divide-slate-100 text-sm">
        {upcoming.slice(0, 6).map((e) => {
          const c = coverage(e);
          const unpublished = e.shifts.filter((s) => s.personId && !s.publishedAt).length;
          return (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
              <span className="min-w-0">
                <Link href={`/events/${e.id}`} className="font-medium hover:underline">
                  {e.title}
                </Link>
                <span className="block text-slate-500 time">
                  {formatShortDay(e.startsAt)}, {formatTime(e.startsAt)}
                </span>
              </span>
              <span className="text-right text-slate-600 time">
                {c.confirmed}/{c.total} filled
                {unpublished > 0 && <span className="block font-medium text-amber-800">{unpublished} unpublished</span>}
              </span>
            </li>
          );
        })}
        {past.slice(0, 3).map((e) => {
          const crew = e.shifts.filter((s) => s.personId && s.publishedAt);
          const attended = crew.filter((s) => came.has(s.id)).length;
          return (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
              <span className="min-w-0">
                <Link href={`/events/${e.id}`} className="font-medium hover:underline">
                  {e.title}
                </Link>
                <span className="block text-slate-500 time">{formatShortDay(e.startsAt)}, done</span>
              </span>
              <span className="text-right text-slate-600 time">
                {attended} of {crew.length} came
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
