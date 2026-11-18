import { redirect } from "next/navigation";
import { ScheduleLinkGone, signInHref } from "@/components/schedule-link-notice";
import { RequestLeave } from "@/components/leave-request";
import { features } from "@/lib/features";
import { viewer } from "@/lib/permissions";
import { listLeave, personByScheduleToken } from "@/lib/data";
import { formatDay, today } from "@/lib/time";

export const metadata = { title: "My Leave", robots: { index: false } };

const STATUS = {
  pending: ["Waiting for approval", "bg-amber-50 text-amber-800 ring-amber-200"],
  approved: ["Approved", "bg-emerald-50 text-emerald-800 ring-emerald-200"],
  denied: ["Denied", "bg-red-50 text-red-700 ring-red-200"],
} as const;

/**
 * A crew member's own days off, from their private link: its own tab, since students had no Leave tab
 * and the button sat at the very bottom of My Schedule (walkthrough, 2026-11-13).
 */
export default async function MyLeavePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const person = await personByScheduleToken(token);
  if (!person) return <ScheduleLinkGone />;
  if (!features().leave) redirect(`/my/${token}`);
  // Changes need a sign-in; the link alone only shows the schedule (security review, 2026-11-18).
  const signedInHere = (await viewer())?.id === person.id;
  if (!signedInHere) redirect(signInHref(`/my/${token}/leave`));
  const day = today();
  const leave = await listLeave({ personId: person.id });
  const upcoming = leave.filter((l) => l.endDay >= day);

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
            <li key={l.id} className="flex items-center justify-between gap-3 p-4 text-sm">
              <span>
                {formatDay(`${l.startDay} 00:00:00`)}
                {l.endDay !== l.startDay && ` – ${formatDay(`${l.endDay} 00:00:00`)}`}
                {l.notes && <span className="block text-slate-500">{l.notes}</span>}
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS[l.status][1]}`}>
                {STATUS[l.status][0]}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card p-6 text-center text-sm text-slate-500">No days off requested.</p>
      )}
    </div>
  );
}
