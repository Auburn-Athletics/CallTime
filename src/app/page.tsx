import { cookies } from "next/headers";
import Link from "next/link";
import { deleteDocument, updateDashboard, uploadDocument } from "@/app/actions";
import { ClockCard } from "@/components/clock-card";
import { ConfirmButton } from "@/components/confirm-button";
import { OpenShifts } from "@/components/open-shifts";
import { ReleaseShift } from "@/components/release-shift";
import { EventCard } from "@/components/event-card";
import { BirthdayBanner, BirthdayList } from "@/components/birthdays";
import { SlackPanel } from "@/components/slack-panel";
import { slackFeeds } from "@/lib/slack";
import { Avatar, Empty, PageHeader, StatusBadge } from "@/components/ui";
import {
  anniversariesWithin,
  birthdaysWithin,
  clockState,
  type ClockState,
  listDocuments,
  listEvents,
  listShowTypes,
  openShiftsFor,
  type OpenShiftOffer,
  openShiftsSoon,
  upcomingShiftsFor,
  workingOn,
} from "@/lib/data";
import { parsePrefs, PREFS_COOKIE, WIDGETS, type WidgetId } from "@/lib/dashboard-prefs";
import { addDays, formatDay, formatShortDay, formatTime, nowLocal, today } from "@/lib/time";
import { isAdmin, requirePage, type Viewer } from "@/lib/permissions";

export default async function DashboardPage() {
  const viewer = await requirePage("employee");
  const day = today();
  const [clock, offers, birthdaysToday] = await Promise.all([
    clockState(viewer.id, nowLocal()),
    openShiftsFor(viewer.id, nowLocal()),
    birthdaysWithin(day, 1),
  ]);
  const banner = <BirthdayBanner today={birthdaysToday} meId={viewer.id} />;
  if (viewer.role === "employee") return <EmployeeHome me={viewer} clock={clock} offers={offers} day={day} banner={banner} />;
  const prefs = parsePrefs((await cookies()).get(PREFS_COOKIE)?.value);
  const visible = prefs.order.filter((id) => !prefs.hidden.includes(id));

  const panels: Record<WidgetId, () => Promise<React.ReactNode>> = {
    working: () => WorkingToday(day),
    events: () => UpcomingEvents(day),
    birthdays: () => Birthdays(day),
    anniversaries: () => Anniversaries(day),
    open: () => OpenPositions(day),
    files: () => SharedFiles(isAdmin(viewer)),
    slack: async () => <SlackPanel feeds={await slackFeeds()} admin={isAdmin(viewer)} />,
  };
  const rendered = await Promise.all(visible.map((id) => panels[id]()));

  return (
    <>
      <PageHeader title="Dashboard" subtitle={formatDay(`${day} 00:00:00`)} />
      {banner}

      {(clock.open || clock.shift || clock.anytime.length > 0) && <ClockCard state={clock} />}
      <OpenShifts offers={offers} />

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
                    <button name="op" value={`up:${id}`} disabled={i === 0} className={MOVE_BUTTON} aria-label={`Move ${label} up`}>
                      <svg
                        viewBox="0 0 20 20"
                        className="h-5 w-5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M5 12.5l5-5 5 5" />
                      </svg>
                    </button>
                    <button
                      name="op"
                      value={`down:${id}`}
                      disabled={i === prefs.order.length - 1}
                      className={MOVE_BUTTON}
                      aria-label={`Move ${label} down`}
                    >
                      <svg
                        viewBox="0 0 20 20"
                        className="h-5 w-5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M5 7.5l5 5 5-5" />
                      </svg>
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
            <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500 uppercase">{WIDGETS.find((w) => w.id === id)!.label}</h2>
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

function when(on: string, day: string) {
  return on === day ? "Today" : formatDay(`${on} 00:00:00`);
}

async function Birthdays(day: string) {
  return <BirthdayList list={await birthdaysWithin(day, 7)} day={day} />;
}

async function Anniversaries(day: string) {
  const list = await anniversariesWithin(day, 7);
  if (!list.length) return <Empty>No work anniversaries in the next 7 days.</Empty>;
  return (
    <ul className="card divide-y divide-slate-100">
      {list.map((a) => (
        <li key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
          <Avatar person={a} size={32} />
          <span className="flex-1">
            <Link href={`/staff/${a.id}`} className="font-medium hover:underline">
              {a.name}
            </Link>
            <span className="block text-slate-500">
              {a.years} {a.years === 1 ? "year" : "years"} in the department
            </span>
          </span>
          <span className={a.on === day ? "font-semibold text-accent" : "text-slate-500"}>{when(a.on, day)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Customize dashboard's move up / move down buttons: bordered and in brand color so they're easy to spot and tap. */
const MOVE_BUTTON =
  "flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-brand shadow-sm hover:border-brand hover:bg-brand hover:text-white disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-300 disabled:shadow-none";

async function OpenPositions(day: string) {
  const list = await openShiftsSoon(day, 21);
  if (!list.length) return <Empty>No open shifts posted for the next 3 weeks.</Empty>;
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
            {open.some((s) => !s.publishedAt) && <span className="ml-1 text-xs text-slate-500">(not published yet)</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function fileKind(name: string) {
  return (name.split(".").pop() ?? "").slice(0, 4).toUpperCase() || "FILE";
}

async function SharedFiles(admin: boolean) {
  const docs = await listDocuments();
  return (
    <div className="card">
      {docs.length ? (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-[10px] font-bold text-brand">
                {fileKind(d.fileName)}
              </span>
              <a href={`/files/${d.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1">
                <span className="block truncate font-medium hover:underline">{d.title}</span>
                <span className="block text-xs text-slate-500">
                  {fileSize(d.size)} · Added {formatShortDay(d.uploadedAt)}
                </span>
              </a>
              {admin && (
                <form action={deleteDocument}>
                  <input type="hidden" name="id" value={d.id} />
                  <ConfirmButton message={`Remove "${d.title}" for everyone?`} className="text-xs text-slate-400 hover:text-red-600">
                    Remove
                  </ConfirmButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="p-4 text-sm text-slate-500">No shared files yet.</p>
      )}
      <details className={`border-t border-slate-100 ${admin ? "" : "hidden"}`}>
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-brand">Add a file</summary>
        <form action={uploadDocument} className="flex flex-wrap items-end gap-2 px-4 pb-4">
          <label className="min-w-48 flex-1">
            <span className="label">Title</span>
            <input name="title" placeholder="e.g. Crew handbook 2026" className="input" />
          </label>
          <label className="min-w-48 flex-1">
            <span className="label">File (up to 10 MB)</span>
            <input
              type="file"
              name="file"
              required
              className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-light file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand"
            />
          </label>
          <button className="btn-primary">Upload</button>
        </form>
      </details>
    </div>
  );
}

/** An employee's dashboard: the time clock and their next few shifts. */
async function EmployeeHome({
  me,
  clock,
  offers,
  day,
  banner,
}: {
  me: Viewer;
  clock: ClockState;
  offers: OpenShiftOffer[];
  day: string;
  banner: React.ReactNode;
}) {
  const [all, slack] = await Promise.all([upcomingShiftsFor(me.id, day, { publishedOnly: true }), slackFeeds()]);
  const shifts = all.slice(0, 5);
  const now = nowLocal();
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={`Hi, ${me.firstName}`} subtitle={formatDay(`${day} 00:00:00`)} />
      {banner}
      <ClockCard state={clock} />
      <OpenShifts offers={offers} />
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Upcoming shifts</h2>
        <Link href={`/my/${me.scheduleToken}`} className="text-sm font-medium text-brand hover:underline">
          My schedule ›
        </Link>
      </div>
      {shifts.length ? (
        <ul className="card divide-y divide-slate-100">
          {shifts.map((s) => (
            <li key={s.id} className="p-4 text-sm">
              <p className="font-semibold text-brand">{formatDay(s.startsAt)}</p>
              <p className="font-medium">{s.title}</p>
              <p className="text-slate-600">
                {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
              </p>
              {s.startsAt > now && <ReleaseShift shiftId={s.id} released={!!s.releasedAt} />}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>You have no upcoming shifts.</Empty>
      )}
      {/* Only once an administrator has connected Slack. */}
      {slack && (
        <section className="mt-8">
          <h2 className="mb-3 font-semibold">Slack</h2>
          <SlackPanel feeds={slack} admin={false} />
        </section>
      )}
    </div>
  );
}
