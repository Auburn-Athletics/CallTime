import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, ShowTypeChip } from "@/components/ui";
import { getEvent, getEventGroup, isPublishedGame, listShowTypes } from "@/lib/data";
import { ShiftDetails } from "@/components/shift-details";
import { ShowAtAGlance } from "@/components/show-at-a-glance";
import { glanceForShifts } from "@/lib/production-books";
import { gameShiftDetails, listShiftDetailTemplates, shiftDetailsFor } from "@/lib/shift-details";
import type { Viewer } from "@/lib/permissions";
import { formatDay, formatTime } from "@/lib/time";

/**
 * A game as an employee sees it (Dec 7 list, Jake: employee links to games went to a No Access page). Read only: when
 * and where, their own shift, and who else is on the published crew. No pay, no crew tools, and drafts stay hidden.
 */
export async function EmployeeGame({ viewer, eventId }: { viewer: Viewer; eventId: number }) {
  const opened = await getEvent(eventId);
  if (!opened) notFound();
  const crews = (await getEventGroup(opened)).filter(isPublishedGame);
  if (!crews.length) notFound();
  const event = crews[0];
  const [showTypes, templates, own] = await Promise.all([listShowTypes(), listShiftDetailTemplates(), gameShiftDetails(crews.map((c) => c.id))]);
  const mine = crews.flatMap((c) =>
    c.shifts.filter((s) => s.personId === viewer.id && s.publishedAt && s.status !== "declined").map((s) => ({ ...s, crew: c })),
  );
  // Shift Details and Add to Calendar here too, so a game link is all a student needs on game day (walkthrough, Dec 7).
  const details = mine.length
    ? shiftDetailsFor(
        templates,
        { ...mine[0].crew, showTypeName: showTypes.find((t) => t.id === mine[0].crew.showTypeId)?.name },
        own.get(mine[0].crew.id),
      )
    : null;
  // Show at a Glance from the game's production book (Jake, 2026-12-09), for the position they're working.
  const glances = await glanceForShifts(
    mine.map((s) => ({
      id: s.id,
      eventId: s.crew.id,
      positionId: s.positionId,
      showTypeName: showTypes.find((t) => t.id === s.crew.showTypeId)?.name,
    })),
    viewer.id,
  );
  const glance = mine.map((s) => glances.get(s.id)).find(Boolean);
  return (
    <>
      <PageHeader
        plain
        title={event.title}
        subtitle={
          <>
            {formatDay(event.startsAt)} · Call Time {formatTime(event.callTime)} · Game Time {formatTime(event.startsAt)} – {formatTime(event.endsAt)}
          </>
        }
        actions={
          <Link href="/my" className="btn-secondary">
            My Schedule
          </Link>
        }
      />
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
        {crews.map((crew) => (
          <ShowTypeChip key={crew.id} showType={showTypes.find((t) => t.id === crew.showTypeId)} />
        ))}
        {event.opponent && (
          <span className="font-medium text-slate-800">
            {event.homeAway === "away" ? "at" : "vs."} {event.opponent}
          </span>
        )}
        {event.venue && <span>{event.venue}</span>}
        {event.outlet && <span>{event.outlet}</span>}
      </div>
      {mine.length > 0 && (
        <section className="card mb-6 p-4" aria-labelledby="your-shift">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 id="your-shift" className="font-semibold">
              Your {mine.length === 1 ? "Shift" : "Shifts"}
            </h2>
            <div className="flex flex-wrap gap-2">
              {details && <ShiftDetails details={details} label={event.title} />}
              {glance && <ShowAtAGlance data={glance} label={event.title} />}
              <a
                href={`/events/${event.id}/calendar.ics`}
                className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"
              >
                Add to Calendar
              </a>
            </div>
          </div>
          <ul className="space-y-1 text-sm">
            {mine.map((s) => (
              <li key={s.id}>
                <span className="font-medium">{s.positionName}</span> · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
              </li>
            ))}
          </ul>
        </section>
      )}
      {crews.map((crew) => {
        const byPosition = new Map<string, string[]>();
        for (const s of crew.shifts) {
          if (!s.publishedAt || !s.personName) continue;
          byPosition.set(s.positionName, [...(byPosition.get(s.positionName) ?? []), s.personName]);
        }
        return (
          <section
            key={crew.id}
            className="mb-6"
            aria-label={`Crew${crews.length > 1 ? `, ${showTypes.find((t) => t.id === crew.showTypeId)?.name ?? ""}` : ""}`}
          >
            <h2 className="mb-2 font-semibold">Crew</h2>
            {byPosition.size ? (
              <ul className="card divide-y divide-slate-100">
                {[...byPosition].map(([position, names]) => (
                  <li key={position} className="flex flex-wrap items-baseline justify-between gap-x-3 p-3 text-sm">
                    <span className="font-medium">{position}</span>
                    <span className="text-slate-700">{names.join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="card p-4 text-sm text-slate-600">No one is on the published crew yet.</p>
            )}
          </section>
        );
      })}
    </>
  );
}
