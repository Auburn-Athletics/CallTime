"use client";

import Link from "next/link";
import { features } from "@/lib/features";
import { useActionState, useEffect, useRef, useState } from "react";
import { approveLeave, approvePickup, declinePickup, denyLeave } from "@/app/actions";
import { approveSwap, declineSwap } from "@/app/swap-actions";
import { Avatar } from "@/components/ui";
import { celebrate } from "./celebrate";
import type { AdminRequests } from "@/lib/data";
import { formatDay, formatShortDay, formatTime } from "@/lib/time";

type Which = "releases" | "open" | "leave" | "swaps";

const name = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`;
const when = (local: string) => `${formatShortDay(local)} at ${formatTime(local)}`;
const shiftTimes = (s: { startsAt: string; endsAt: string }) => `${formatDay(s.startsAt)} · ${formatTime(s.startsAt)} – ${formatTime(s.endsAt)}`;
const leaveDays = (l: { startDay: string; endDay: string }) => {
  const n = Math.round((Date.parse(`${l.endDay}T00:00:00Z`) - Date.parse(`${l.startDay}T00:00:00Z`)) / 86_400_000) + 1;
  const range =
    l.startDay === l.endDay
      ? formatDay(`${l.startDay} 00:00:00`)
      : `${formatShortDay(`${l.startDay} 00:00:00`)} – ${formatShortDay(`${l.endDay} 00:00:00`)}`;
  return `${range} · ${n} ${n === 1 ? "day" : "days"}`;
};

/**
 * Shift releases, open shift requests and leave requests as buttons in the
 * header bar of an administrator's dashboard (Jake, 2026-10-15). Each shows
 * how many are waiting and opens a pop-up to approve them. Open shift
 * requests only appear when someone has asked for one.
 */
export function HeaderRequests({
  data,
  kinds = { shifts: true, leave: true },
}: {
  data: AdminRequests;
  kinds?: { shifts: boolean; leave: boolean };
}) {
  const [which, setWhich] = useState<Which | null>(null);
  const waitingPickups = data.releases.filter((r) => r.requests.length).length;
  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-2">
        {kinds.shifts && (
          <HeaderButton label="Shift releases" count={data.releases.length} alert={waitingPickups > 0} onClick={() => setWhich("releases")}>
            <path d="M4 7h11l-3-3M16 13H5l3 3" />
          </HeaderButton>
        )}
        {data.open.length > 0 && (
          <HeaderButton label="Open shift requests" count={data.open.length} alert onClick={() => setWhich("open")}>
            <path d="M10 4v12M4 10h12" />
          </HeaderButton>
        )}
        {data.swaps.length > 0 && (
          <HeaderButton label="Shift swaps" count={data.swaps.length} alert onClick={() => setWhich("swaps")}>
            <path d="M5 7h10M12 4l3 3-3 3M15 13H5M8 10l-3 3 3 3" />
          </HeaderButton>
        )}
        {kinds.leave && (
          <HeaderButton label="Leave requests" count={data.leave.length} alert={data.leave.length > 0} onClick={() => setWhich("leave")}>
            <rect x="3.5" y="5" width="13" height="11.5" rx="2" />
            <path d="M3.5 9h13M7 3v3.5M13 3v3.5" />
          </HeaderButton>
        )}
      </div>
      <RequestsDialog which={which} onClose={() => setWhich(null)}>
        {which === "releases" && <Releases releases={data.releases} />}
        {which === "open" && <OpenRequests requests={data.open} />}
        {which === "leave" && <LeaveRequests leave={data.leave} />}
        {which === "swaps" && <Swaps swaps={data.swaps} />}
      </RequestsDialog>
    </>
  );
}

/** A pill in the header bar; on phones just the icon and count. Colored opposite to what it sits on (.bar-pill in globals.css). */
function HeaderButton({
  label,
  count,
  alert,
  onClick,
  children,
}: {
  label: string;
  count: number;
  alert: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      title={label}
      className="bar-pill relative flex items-center gap-1.5 rounded-full px-2.5 py-2 text-sm font-semibold shadow-sm sm:px-3 sm:py-1.5"
    >
      <svg
        viewBox="0 0 20 20"
        className="h-5 w-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {children}
      </svg>
      <span className="sr-only whitespace-nowrap lg:not-sr-only">{label}</span>
      <span
        className={`absolute -top-1.5 -right-1.5 min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold lg:static ${
          alert ? "bg-red-600 text-white" : "bg-current/15"
        } ${count ? "" : "hidden lg:inline"}`}
      >
        {count > 99 ? "99+" : count}
      </span>
      <span className="sr-only"> waiting</span>
    </button>
  );
}

const TITLES: Record<Which, { title: string; intro: string }> = {
  releases: { title: "Shift releases", intro: "Shifts employees have released. Approve a coworker who picked one up to move it to them." },
  open: { title: "Open shift requests", intro: "Employees asking to work an open shift." },
  leave: { title: "Leave requests", intro: "Time off waiting for a decision." },
  swaps: { title: "Shift swaps", intro: "Trades both employees agreed to. Approve one to switch who works each shift." },
};

function RequestsDialog({ which, onClose, children }: { which: Which | null; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState<Which | null>(null);
  useEffect(() => {
    if (which) {
      setShown(which);
      if (!dialog.current?.open) dialog.current?.showModal();
    }
  }, [which]);
  const copy = shown && TITLES[shown];
  return (
    <dialog
      ref={dialog}
      aria-label={copy?.title}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="m-auto max-h-[min(44rem,calc(100dvh-2rem))] w-[min(36rem,calc(100vw-1.5rem))] rounded-xl p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      {copy && (
        <div className="p-5">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{copy.title}</h2>
              <p className="text-sm text-slate-500">{copy.intro}</p>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary btn-sm">
              Close
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

function Message({ state }: { state: { ok?: string; error?: string } | null }) {
  if (state?.ok)
    return (
      <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">
        {state.ok}
      </p>
    );
  if (state?.error)
    return (
      <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
        {state.error}
      </p>
    );
  return null;
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>
);

/** Approve and Decline for one pickup request, sharing the list's message. */
function PickupButtons({
  id,
  approve,
  decline,
  pending,
}: {
  id: number;
  approve: (f: FormData) => void;
  decline: (f: FormData) => void;
  pending: boolean;
}) {
  return (
    <div className="flex shrink-0 gap-2">
      <form action={decline}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-secondary btn-sm" disabled={pending}>
          Decline
        </button>
      </form>
      <form action={approve}>
        <input type="hidden" name="id" value={id} />
        <button className="btn-primary btn-sm" disabled={pending}>
          Approve
        </button>
      </form>
    </div>
  );
}

/** A green check when an approval goes through (Jake, 2026-11-02). */
function useCheckOnApprove(state: { ok?: string } | null) {
  useEffect(() => {
    if (state?.ok) celebrate("check");
  }, [state]);
}

function usePickupActions() {
  const [approved, approve, approving] = useActionState(approvePickup, null);
  useCheckOnApprove(approved);
  const [declined, decline, declining] = useActionState(declinePickup, null);
  // Whichever was used last decides the message.
  const [last, setLast] = useState<"approve" | "decline" | null>(null);
  return {
    state: last === "approve" ? approved : last === "decline" ? declined : null,
    approve: (f: FormData) => (setLast("approve"), approve(f)),
    decline: (f: FormData) => (setLast("decline"), decline(f)),
    pending: approving || declining,
  };
}

function Releases({ releases }: { releases: AdminRequests["releases"] }) {
  const { state, approve, decline, pending } = usePickupActions();
  return (
    <>
      <Message state={state} />
      {releases.length === 0 ? (
        <Empty>No released shifts right now.</Empty>
      ) : (
        <ul className="space-y-3">
          {releases.map((r) => (
            <li key={r.shiftId} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start gap-3">
                <Avatar person={r.by} size={40} />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-semibold">{name(r.by)}</p>
                  <p className="text-slate-700">
                    {r.positionName} ·{" "}
                    <Link href={`/events/${r.eventId}`} className="hover:underline">
                      {r.title}
                    </Link>
                  </p>
                  <p className="text-slate-600">{shiftTimes(r)}</p>
                  <p className="mt-0.5 text-xs text-violet-800">Released {when(r.releasedAt)}</p>
                  {r.note && <p className="mt-1 text-xs text-slate-600">&ldquo;{r.note}&rdquo;</p>}
                </div>
              </div>
              {r.requests.length ? (
                <ul className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  {r.requests.map((q) => (
                    <li key={q.id} className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Avatar person={q.person} size={36} />
                        <div className="min-w-0 text-sm">
                          <p className="font-medium">{name(q.person)}</p>
                          <p className="text-xs text-slate-500">
                            Picked up {when(q.createdAt)}
                            {q.hoursLeft !== undefined &&
                              features().hourLimits &&
                              ` · ${q.hoursLeft == null ? "No hour limit" : `${Math.round(q.hoursLeft * 10) / 10} hrs left that week`}`}
                          </p>
                        </div>
                      </div>
                      <PickupButtons id={q.id} approve={approve} decline={decline} pending={pending} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-500">No one has picked it up yet.</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function OpenRequests({ requests }: { requests: AdminRequests["open"] }) {
  const { state, approve, decline, pending } = usePickupActions();
  return (
    <>
      <Message state={state} />
      {requests.length === 0 ? (
        <Empty>No open shift requests right now.</Empty>
      ) : (
        <ul className="space-y-3">
          {requests.map((q) => (
            <li key={q.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div className="flex min-w-0 items-start gap-3">
                <Avatar person={q.person} size={40} />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">{name(q.person)}</p>
                  <p className="text-slate-700">
                    {q.positionName} ·{" "}
                    <Link href={`/events/${q.eventId}`} className="hover:underline">
                      {q.title}
                    </Link>
                  </p>
                  <p className="text-slate-600">{shiftTimes(q)}</p>
                  <p className="mt-0.5 text-xs text-sky-800">
                    {q.spots} open {q.spots === 1 ? "spot" : "spots"} · Requested {when(q.createdAt)}
                  </p>
                </div>
              </div>
              <PickupButtons id={q.id} approve={approve} decline={decline} pending={pending} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Swaps({ swaps }: { swaps: AdminRequests["swaps"] }) {
  const [approved, approve, approving] = useActionState(approveSwap, null);
  useCheckOnApprove(approved);
  const [declined, decline, declining] = useActionState(declineSwap, null);
  const [last, setLast] = useState<"approve" | "decline" | null>(null);
  const side = (p: AdminRequests["swaps"][number]["requester"], s: AdminRequests["swaps"][number]["from"]) => (
    <div className="flex min-w-0 items-start gap-2.5">
      <Avatar person={p} size={36} />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{name(p)} gives up</p>
        <p className="text-slate-700">
          {s.positionName} ·{" "}
          <Link href={`/events/${s.eventId}`} className="hover:underline">
            {s.title}
          </Link>
        </p>
        <p className="text-slate-600">{shiftTimes(s)}</p>
      </div>
    </div>
  );
  return (
    <>
      <Message state={last === "approve" ? approved : last === "decline" ? declined : null} />
      {swaps.length === 0 ? (
        <Empty>No shift swaps waiting.</Empty>
      ) : (
        <ul className="space-y-3">
          {swaps.map((s) => (
            <li key={s.id} className="rounded-xl border border-slate-200 p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                {side(s.requester, s.from)}
                {side(s.partner, s.to)}
              </div>
              {s.note && <p className="mt-2 text-xs text-slate-600">&ldquo;{s.note}&rdquo;</p>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <p className="text-xs text-slate-500">Asked {when(s.createdAt)}. Both agreed.</p>
                <div className="flex gap-2">
                  <form action={(f) => (setLast("decline"), decline(f))}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn-secondary btn-sm" disabled={approving || declining}>
                      Decline
                    </button>
                  </form>
                  <form action={(f) => (setLast("approve"), approve(f))}>
                    <input type="hidden" name="id" value={s.id} />
                    <button className="btn-primary btn-sm" disabled={approving || declining}>
                      Approve
                    </button>
                  </form>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function LeaveRequests({ leave }: { leave: AdminRequests["leave"] }) {
  return leave.length === 0 ? (
    <Empty>No leave requests waiting.</Empty>
  ) : (
    <ul className="space-y-3">
      {leave.map((l) => (
        <li key={l.id} className="rounded-xl border border-slate-200 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar person={l.person} size={40} />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{name(l.person)}</p>
                <p className="text-slate-700">{leaveDays(l)}</p>
                {l.notes && <p className="mt-1 whitespace-pre-line text-slate-600">{l.notes}</p>}
                <p className="mt-0.5 text-xs text-slate-500">Requested {when(l.createdAt)}</p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <form action={denyLeave}>
                <input type="hidden" name="id" value={l.id} />
                <button className="btn-secondary btn-sm">Decline</button>
              </form>
              <form
                action={async (f) => {
                  await approveLeave(f);
                  celebrate("check");
                }}
              >
                <input type="hidden" name="id" value={l.id} />
                <button className="btn-primary btn-sm">Approve</button>
              </form>
            </div>
          </div>
          {l.shifts.length ? (
            <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-medium">
                Scheduled for {l.shifts.length} {l.shifts.length === 1 ? "shift" : "shifts"} during this leave
              </p>
              <ul className="text-xs">
                {l.shifts.map((s, i) => (
                  <li key={i}>
                    <Link href={`/events/${s.eventId}`} className="hover:underline">
                      {formatShortDay(s.startsAt)} {formatTime(s.startsAt)} · {s.title} · {s.positionName}
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs">Approving doesn&rsquo;t take them off these shifts.</p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-slate-500">Not scheduled for any shifts during this leave.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
