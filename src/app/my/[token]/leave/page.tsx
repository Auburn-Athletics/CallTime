import { redirect } from "next/navigation";
import { ScheduleLinkGone, signInHref } from "@/components/schedule-link-notice";
import { CancelLeave } from "@/components/cancel-leave";
import { RequestLeave } from "@/components/leave-request";
import { features } from "@/lib/features";
import { viewer } from "@/lib/permissions";
import { ReleaseShift } from "@/components/release-shift";
import { SwapShift } from "@/components/swap-shift";
import { listLeave, personByScheduleToken, upcomingShiftsFor } from "@/lib/data";
import { formatDay, formatShortDay, formatTime, nowLocal, today } from "@/lib/time";

export const metadata = { title: "My Leave", robots: { index: false } };

const STATUS = {
  pending: ["Waiting for approval", "bg-amber-50 text-amber-800 ring-amber-200"],
  approved: ["Approved", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  denied: ["Denied", "bg-red-50 text-red-700 ring-red-200"],
  cancelled: ["Cancelled", "bg-slate-100 text-slate-600 ring-slate-200"],
} as const;

/**
 * A crew member's own days off, from their private link: its own tab, since students had no Leave tab
 * and the button sat at the very bottom of My Schedule (walkthrough, 2026-11-13).
 */
export default async function MyLeavePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person) return <ScheduleLinkGone />;
  if (!features().leave) redirect("/my");
  // Changes need a sign-in; the link alone only shows the schedule (security review, 2026-11-18).
  const signedInHere = (await viewer())?.id === person.id;
  if (!signedInHere) redirect(signInHref(`/my/${token}/leave`));
  const day = today();
  const [leave, shifts] = await Promise.all([listLeave({ personId: person.id }), upcomingShiftsFor(person.id, day, { publishedOnly: true })]);
  const upcoming = leave.filter((l) => l.endDay >= day);
  const now = nowLocal();
  // Shifts they already have inside a requested or approved leave, to release or swap (review, 2026-11-26).
  const during = (l: (typeof leave)[number]) =>
    l.status === "denied" || l.status === "cancelled"
      ? []
      : shifts.filter((s) => s.startsAt > now && s.startsAt.slice(0, 10) >= l.startDay && s.startsAt.slice(0, 10) <= l.endDay);

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl leading-none font-bold tracking-wide uppercase sm:text-4xl">My Leave</h1>
          <p className="mt-1 text-sm text-slate-500">Ask for days off. You&rsquo;ll get a notification when it&rsquo;s approved.</p>
        </div>
        <RequestLeave person={{ id: person.id, name: person.name }} token={token} today={day} />
      </div>
      <p className="mb-4 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
        Approved days off keep you off new shifts. They don&rsquo;t take you off shifts you already have: release or swap those.
      </p>
      {upcoming.length ? (
        <ul className="card divide-y divide-slate-100">
          {upcoming.map((l) => (
            <li key={l.id} className="p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span>
                  {formatDay(`${l.startDay} 00:00:00`)}
                  {l.endDay !== l.startDay && ` – ${formatDay(`${l.endDay} 00:00:00`)}`}
                  {l.notes && <span className="block text-slate-500">{l.notes}</span>}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS[l.status][1]}`}>
                  {STATUS[l.status][0]}
                </span>
              </div>
              {(l.status === "pending" || l.status === "approved") && (
                <div className="mt-3">
                  <CancelLeave id={l.id} approved={l.status === "approved"} token={token} />
                </div>
              )}
              {during(l).length > 0 && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <p className="font-medium text-amber-900">
                    You&rsquo;re still on {during(l).length === 1 ? "this shift" : `these ${during(l).length} shifts`} during this leave:
                  </p>
                  <ul className="mt-2 space-y-3">
                    {during(l).map((s) => (
                      <li key={s.id} className="rounded-md bg-white p-3 ring-1 ring-amber-100">
                        <p className="font-medium">
                          {formatShortDay(s.startsAt)} · {s.title}
                        </p>
                        <p className="text-slate-600">
                          {s.positionName} · {formatTime(s.startsAt)} – {formatTime(s.endsAt)}
                        </p>
                        <ReleaseShift
                          shiftId={s.id}
                          released={!!s.releasedAt}
                          token={token}
                          label={`${s.title} · ${s.positionName}`}
                          extra={
                            !s.releasedAt && (
                              <SwapShift shiftId={s.id} token={token} label={`${s.title} · ${s.positionName} · ${formatDay(s.startsAt)}`} />
                            )
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="card p-6 text-center text-sm text-slate-500">No days off requested.</p>
      )}
    </div>
  );
}
