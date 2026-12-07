import Link from "next/link";
import { approveLeave, denyLeave } from "@/app/actions";
import { ToastForm } from "@/components/toast-form";
import { ConfirmButton } from "@/components/confirm-button";
import { CancelLeave } from "@/components/cancel-leave";
import { RequestLeave } from "@/components/leave-request";
import { Avatar, Empty, PageHeader } from "@/components/ui";
import { listLeave, listPeople, type LeaveRow } from "@/lib/data";
import { formatDay, formatShortDay, formatTime, today } from "@/lib/time";
import { can, requirePage, viewer } from "@/lib/permissions";
import { features } from "@/lib/features";
import { redirect } from "next/navigation";

export const metadata = { title: "Leave" };

const days = (r: LeaveRow) => Math.round((Date.parse(`${r.endDay}T00:00:00Z`) - Date.parse(`${r.startDay}T00:00:00Z`)) / 86_400_000) + 1;
const range = (r: LeaveRow) =>
  r.startDay === r.endDay
    ? formatDay(`${r.startDay} 00:00:00`)
    : `${formatShortDay(`${r.startDay} 00:00:00`)} – ${formatShortDay(`${r.endDay} 00:00:00`)}`;

/**
 * Leave requests: anyone can request leave here (or from their My schedule
 * link); admins approve or deny. Approved leave marks the days unavailable,
 * so the crew picker stops offering that person.
 */
export default async function LeavePage() {
  // Administrators, and added roles with Approve Leave (Jake, 2026-10-21), decide requests.
  // The reason someone gave is for whoever approves it: schedulers see the dates (walkthrough, 2026-11-13).
  // Employees whose added role may Approve Leave open it too (Dec 7 list, Jake); everyone else below a scheduler goes to My Leave.
  const viewing = await viewer();
  // A student who types /leave (or follows an old link) lands on their own leave, like /availability (walkthrough, Dec 7).
  if (viewing?.role === "employee" && !can(viewing, "leave")) redirect("/my/leave");
  const me = can(viewing, "leave") && viewing ? viewing : await requirePage("scheduler");
  const admin = can(me, "leave");
  // The department can turn the Leave tab off (Admin settings › Scheduling, Jake 2026-10-21).
  if (!features().leave) redirect("/");
  const day = today();
  // Schedulers don't see or approve other people's leave (Nov 27 list, Jake): only their own requests, and only for themselves.
  const [requests, people] = await Promise.all([admin ? listLeave() : listLeave({ personId: me.id }), admin ? listPeople() : []]);
  const pending = requests.filter((r) => r.status === "pending");
  const approved = requests.filter((r) => r.status === "approved" && r.endDay >= day).sort((a, b) => a.startDay.localeCompare(b.startDay));
  const history = requests.filter((r) => r.status === "denied" || r.status === "cancelled" || (r.status === "approved" && r.endDay < day));

  return (
    <>
      <PageHeader
        title="Leave"
        subtitle={
          admin
            ? "Requests go to administrators. Approved leave marks the person unavailable."
            : "Your leave requests. An administrator approves them."
        }
        actions={
          admin ? (
            <RequestLeave people={people.map((p) => ({ id: p.id, name: `${p.lastName}, ${p.firstName}` }))} today={day} />
          ) : (
            <RequestLeave person={{ id: me.id, name: `${me.firstName} ${me.lastName}` }} today={day} />
          )
        }
      />

      <section className="mb-8">
        <h2 className="mb-3 font-semibold">
          Waiting for approval <span className="text-slate-500">({pending.length})</span>
        </h2>
        {pending.length ? (
          <ul className="space-y-3">
            {pending.map((r) => (
              <LeaveCard key={r.id} r={r} showNotes={admin || r.personId === me.id}>
                {(!admin || r.personId === me.id) && <CancelLeave id={r.id} approved={false} />}
                {admin && (
                  <>
                    <ToastForm action={denyLeave} message="Leave denied.">
                      <input type="hidden" name="id" value={r.id} />
                      <button className="btn-secondary">Deny</button>
                    </ToastForm>
                    <ToastForm action={approveLeave} message="Leave approved.">
                      <input type="hidden" name="id" value={r.id} />
                      <button className="btn-primary">Approve</button>
                    </ToastForm>
                  </>
                )}
              </LeaveCard>
            ))}
          </ul>
        ) : (
          <Empty>No leave waiting for approval.</Empty>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-3 font-semibold">Approved, coming up</h2>
        {approved.length ? (
          <ul className="space-y-3">
            {approved.map((r) => (
              <LeaveCard key={r.id} r={r} showNotes={admin || r.personId === me.id}>
                {(!admin || r.personId === me.id) && <CancelLeave id={r.id} approved />}
                {admin && (
                  <>
                    <form action={denyLeave}>
                      <input type="hidden" name="id" value={r.id} />
                      <ConfirmButton
                        className="text-sm font-medium text-red-700 hover:underline"
                        message="Take back this approval? The days become available again."
                      >
                        Take back approval
                      </ConfirmButton>
                    </form>
                  </>
                )}
              </LeaveCard>
            ))}
          </ul>
        ) : (
          <Empty>No approved leave coming up.</Empty>
        )}
      </section>

      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer font-semibold">Past and denied ({history.length})</summary>
          <ul className="mt-3 space-y-3">
            {history.map((r) => (
              <LeaveCard key={r.id} r={r} showNotes={admin || r.personId === me.id} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function LeaveCard({ r, children, showNotes }: { r: LeaveRow; children?: React.ReactNode; showNotes: boolean }) {
  const tone = {
    pending: "bg-amber-50 text-amber-800 ring-amber-200",
    approved: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    denied: "bg-red-50 text-red-700 ring-red-200",
    cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
  }[r.status];
  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <Avatar person={{ id: r.personId, firstName: r.firstName, lastName: r.lastName, photoVersion: r.photoVersion }} size={40} />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            <Link href={`/staff/${r.personId}`} className="hover:underline">
              {r.lastName}, {r.firstName}
            </Link>
            <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${tone}`}>{r.status}</span>
          </p>
          <p className="text-sm text-slate-700">
            {range(r)} · {days(r)} {days(r) === 1 ? "day" : "days"}
          </p>
          {showNotes && r.notes && <p className="mt-1 text-sm whitespace-pre-line text-slate-600">{r.notes}</p>}
          <p className="mt-1 text-xs text-slate-500">Requested {formatShortDay(r.createdAt)}</p>
          {r.conflicts.length > 0 && r.status !== "denied" && r.status !== "cancelled" && (
            <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-medium">Scheduled during this leave:</p>
              <ul>
                {r.conflicts.map((c, i) => (
                  <li key={i}>
                    <Link href={`/events/${c.eventId}`} className="hover:underline">
                      {formatShortDay(c.startsAt)} {formatTime(c.startsAt)} · {c.title} · {c.positionName}
                    </Link>
                  </li>
                ))}
              </ul>
              {r.status === "approved" && <p className="mt-1 text-xs">Find someone else for these shifts.</p>}
            </div>
          )}
        </div>
        {children && <div className="flex w-full items-center justify-end gap-2 sm:w-auto">{children}</div>}
      </div>
    </li>
  );
}
