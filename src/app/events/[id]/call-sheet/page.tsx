import Link from "next/link";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { getEvent, getEventGroup, listPeople, listShowTypes } from "@/lib/data";
import { requirePage } from "@/lib/permissions";
import { formatDay, formatTime } from "@/lib/time";

export const metadata = { title: "Call Sheet" };

/**
 * One page for game day: when and where, notes for the crew, and every
 * position with who's on it, their phone and their times. Made to print or
 * save as a PDF and hand out.
 */
export default async function CallSheetPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("scheduler");
  const { id } = await params;
  const opened = await getEvent(Number(id));
  if (!opened) notFound();
  const crews = await getEventGroup(opened);
  const event = crews[0];
  const [showTypes, staff] = await Promise.all([listShowTypes(), listPeople({ includeInactive: true })]);
  const person = new Map(staff.map((p) => [p.id, p]));
  const range = (a: string, b: string) => `${formatTime(a)} – ${formatTime(b)}`;

  return (
    <div className="mx-auto max-w-3xl print:max-w-none">
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <Link href={`/events/${event.id}`} className="text-sm text-brand hover:underline">
          ‹ Back to the game
        </Link>
        <PrintButton label="Print or save as PDF" />
      </div>

      <article className="card p-6 print:border-0 print:p-0 print:shadow-none">
        <header className="mb-4 border-b border-slate-200 pb-4">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Call Sheet</p>
          <h1 className="text-2xl font-semibold tracking-tight">{event.title}</h1>
          <p className="mt-1 text-slate-700">{formatDay(event.startsAt)}</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            {[
              ["Call Time", formatTime(event.callTime)],
              ["Game Time", formatTime(event.startsAt)],
              ["Ends", formatTime(event.endsAt)],
              ["Venue", event.venue ?? "—"],
              ...(event.outlet ? [["Network", event.outlet]] : []),
              ...(event.sport ? [["Sport", event.sport]] : []),
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </header>

        {event.notes && (
          <section className="mb-5">
            <h2 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Notes for the crew</h2>
            <p className="text-sm whitespace-pre-line">{event.notes}</p>
          </section>
        )}

        {crews.map((crew) => {
          const type = showTypes.find((t) => t.id === crew.showTypeId);
          const sameTimes = crew.callTime === event.callTime && crew.endsAt === event.endsAt;
          return (
            <section key={crew.id} className="mb-6 break-inside-avoid">
              <h2 className="mb-2 font-semibold">
                {crews.length > 1 ? `${type?.name ?? "No show type"} crew` : (type?.name ?? "Crew")}
                {!sameTimes && <span className="ml-2 text-sm font-normal text-slate-600">Call {range(crew.callTime, crew.endsAt)}</span>}
              </h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-1.5 pr-3 font-medium">Position</th>
                    <th className="py-1.5 pr-3 font-medium">Name</th>
                    <th className="py-1.5 pr-3 font-medium">Phone</th>
                    <th className="hidden py-1.5 text-right font-medium sm:table-cell">Times</th>
                  </tr>
                </thead>
                <tbody>
                  {crew.shifts.map((s) => {
                    const p = s.personId ? person.get(s.personId) : undefined;
                    return (
                      <tr key={s.id} className="border-b border-slate-100 align-top">
                        <td className="py-1.5 pr-3">{s.positionName}</td>
                        <td className="py-1.5 pr-3 font-medium">
                          {p ? p.name : <span className="font-semibold text-amber-700">{s.pickup ? "Open shift" : "Open"}</span>}
                          {/* On a phone the times sit under the name; a fourth column pushed the page 26px sideways (walkthrough, Dec 14). */}
                          <span className="block text-xs font-normal text-slate-600 time sm:hidden">{range(s.startsAt, s.endsAt)}</span>
                        </td>
                        <td className="py-1.5 pr-3 whitespace-nowrap time">
                          {p?.phone ? (
                            <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">
                              {p.phone}
                            </a>
                          ) : (
                            ""
                          )}
                        </td>
                        <td className="hidden py-1.5 text-right whitespace-nowrap time sm:table-cell">{range(s.startsAt, s.endsAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          );
        })}
      </article>
    </div>
  );
}
