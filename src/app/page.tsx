import { cookies } from "next/headers";
import Link from "next/link";
import { updateDashboard } from "@/app/actions";
import { EventCard } from "@/components/event-card";
import { Empty, PageHeader, StatusBadge } from "@/components/ui";
import { birthdaysWithin, listEvents, listShowTypes, openShiftsSoon, workingOn } from "@/lib/data";
import { parsePrefs, PREFS_COOKIE, WIDGETS, type WidgetId } from "@/lib/dashboard-prefs";
import { addDays, formatDay, formatShortDay, formatTime, today } from "@/lib/time";

export default async function DashboardPage() {
  const day = today();
  const prefs = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value);
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id));

  const panels: Record<WidgetId, () => Promise<React.ReactNode>> = {
    working: () => WorkingToday(day),
    events: () => UpcomingEvents(day),
    birthdays: () => Birthdays(day),
    open: () => OpenPositions(day),
  };
  const rendered = await Promise.all(visible.map((id) => panels[id]()));

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={formatDay(`${day} 00:00:00`)}
        actions={
          <Link href="/events/new" className="btn-primary">
            New event
          </Link>
        }
      />

      <details className="group mb-6">
        <summary className="btn-secondary cursor-pointer list-none">Customize dashboard</summary>
        <div className="card mt-2 max-w-md p-2">
          <p className="px-2 pt-1 pb-2 text-xs text-slate-500">Choose what you see and the order. Saved on this device.</p>
          <form action={updateDashboard}>
            <ul>
              {prefs.order.map((id, i) => {
                const label = WIDGETS.find((w) => w.id === id)!.label;
                const shown = !prefs.hidden.includes(id);
                return (
                  <li key={id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <button
                      name="op"
                      value={`toggle:${id}`}
                      role="switch"
                      aria-checked={shown}
                      aria-label={`Show ${label}`}
                      className={`relative h-5 w-9 shrink-0 rounded-full transition ${shown ? "bg-brand" : "bg-slate-300"}`}
                    >
                      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${shown ? "left-4.5" : "left-0.5"}`} />
                    </button>
                    <span className={`flex-1 text-sm ${shown ? "" : "text-slate-400"}`}>{label}</span>
                    <button name="op" value={`up:${id}`} disabled={i === 0} className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label={`Move ${label} up`}>
                      ↑
                    </button>
                    <button
                      name="op"
                      value={`down:${id}`}
                      disabled={i === prefs.order.length - 1}
                      className="btn px-2 py-1 text-slate-500 hover:bg-slate-100"
                      aria-label={`Move ${label} down`}
                    >
                      ↓
                    </button>
                  </li>
                );
              })}
            </ul>
          </form>
        </div>
      </details>

      {visible.length === 0 && <Empty>Every panel is hidden. Use Customize dashboard to turn some back on.</Empty>}
      <div className="space-y-8">
        {visible.map((id, i) => (
          <section key={id}>
            <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">
              {WIDGETS.find((w) => w.id === id)!.label}
            </h2>
            {rendered[i]}
          </section>
        ))}
      </div>
    </>
  );
}

async function WorkingToday(day: string) {
  const rows = await workingOn(day);
  if (!rows.length) return <Empty>No one is scheduled today.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {rows.map((r) => (
        <li key={r.shiftId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
          <div>
            <Link href={`/staff/${r.personId}`} className="font-medium hover:underline">
              {r.name}
            </Link>
            <p className="text-slate-500">
              {r.positionName} ·{" "}
              <Link href={`/events/${r.eventId}`} className="hover:underline">
                {r.title}
              </Link>
            </p>
          </div>
          <div className="flex items-center gap-2 text-slate-600">
            <span className="tabular-nums">
              {formatTime(r.startsAt)} – {formatTime(r.endsAt)}
            </span>
            <StatusBadge status={r.status} />
          </div>
        </li>
      ))}
    </ul>
  );
}

async function UpcomingEvents(day: string) {
  const [events, showTypes] = await Promise.all([listEvents(day, addDays(day, 7)), listShowTypes()]);
  if (!events.length) return <Empty>No events in the next week.</Empty>;
  const typeById = new Map(showTypes.map((t) => [t.id, t]));
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {events.map((e) => (
        <EventCard key={e.id} event={e} showType={typeById.get(e.showTypeId ?? -1)} />
      ))}
    </div>
  );
}

async function Birthdays(day: string) {
  const list = await birthdaysWithin(day, 7);
  if (!list.length) return <Empty>No birthdays this week.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {list.map((b) => (
        <li key={b.id} className="flex items-center justify-between px-4 py-3 text-sm">
          <Link href={`/staff/${b.id}`} className="font-medium hover:underline">
            {b.name}
          </Link>
          <span className={b.on === day ? "font-semibold text-accent" : "text-slate-500"}>
            {b.on === day ? "Today" : formatDay(`${b.on} 00:00:00`)}
          </span>
        </li>
      ))}
    </ul>
  );
}

async function OpenPositions(day: string) {
  const list = await openShiftsSoon(day, 21);
  if (!list.length) return <Empty>Every position in the next 3 weeks is filled.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {list.map(({ event, open }) => (
        <li key={event.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
          <div>
            <Link href={`/events/${event.id}`} className="font-medium hover:underline">
              {event.title}
            </Link>
            <p className="text-slate-500">{formatShortDay(event.callTime)}</p>
          </div>
          <span className="text-amber-700">
            {open.length} open: {[...new Set(open.map((s) => s.positionName))].join(", ")}
          </span>
        </li>
      ))}
    </ul>
  );
}
